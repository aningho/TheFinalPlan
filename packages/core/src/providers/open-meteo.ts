/*
 * Open-Meteo adapter. Forecast endpoint for dates within 16 days, otherwise
 * an average of the same calendar day from the archive over the last 5 years.
 * Optional API key + base URL support a paid commercial plan.
 */
import { z } from "zod";
import { addDays, daysBetween, parseISODate } from "../utils/dates";
import type { UsageSink } from "./errors";
import type { WeatherForecast, WeatherProvider } from "./weather";

export const WEATHER_ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0)";
const DEFAULT_FORECAST_BASE = "https://api.open-meteo.com";
const DEFAULT_ARCHIVE_BASE = "https://archive-api.open-meteo.com";
const FORECAST_LOOKAHEAD_DAYS = 15;

const dailySchema = z.object({
  daily: z.object({
    time: z.array(z.string()),
    temperature_2m_max: z.array(z.number().nullable()),
    temperature_2m_min: z.array(z.number().nullable()),
    precipitation_sum: z.array(z.number().nullable()),
  }),
});

export type OpenMeteoOptions = {
  apiKey?: string;
  baseUrl?: string;
  archiveBaseUrl?: string;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  todayISO?: string;
  onUsage?: UsageSink;
};

function average(values: Array<number | null | undefined>): number | null {
  const usable = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (usable.length === 0) return null;
  return usable.reduce((sum, value) => sum + value, 0) / usable.length;
}

function round(value: number | null): number | null {
  if (value === null) return null;
  return Math.round(value * 10) / 10;
}

export class OpenMeteoProvider implements WeatherProvider {
  readonly name = "open_meteo";
  readonly enabled = true;
  readonly attribution = WEATHER_ATTRIBUTION;
  private apiKey?: string;
  private forecastBase: string;
  private archiveBase: string;
  private fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  private timeoutMs: number;
  private todayISO: string;
  private onUsage?: UsageSink;

  constructor(options: OpenMeteoOptions = {}) {
    this.apiKey = options.apiKey;
    const custom = options.baseUrl?.replace(/\/+$/, "");
    this.forecastBase = custom ?? DEFAULT_FORECAST_BASE;
    this.archiveBase =
      options.archiveBaseUrl?.replace(/\/+$/, "") ??
      (custom ? custom : DEFAULT_ARCHIVE_BASE);
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.todayISO = options.todayISO ?? new Date().toISOString().slice(0, 10);
    this.onUsage = options.onUsage;
  }

  private buildUrl(base: string, path: string, params: Record<string, string>): string {
    const query = new URLSearchParams(params);
    if (this.apiKey) query.set("apikey", this.apiKey);
    return `${base}${path}?${query.toString()}`;
  }

  private async fetchDaily(
    base: string,
    path: string,
    lat: number,
    lng: number,
    dateISO: string,
  ): Promise<z.infer<typeof dailySchema>["daily"] | null> {
    const url = this.buildUrl(base, path, {
      latitude: String(lat),
      longitude: String(lng),
      daily: "temperature_2m_max,temperature_2m_min,precipitation_sum",
      timezone: "auto",
      start_date: dateISO,
      end_date: dateISO,
    });
    try {
      const response = await this.fetchImpl(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (this.onUsage) void this.onUsage({ provider: this.name, units: 1 });
      if (!response.ok) return null;
      const parsed = dailySchema.safeParse(await response.json());
      return parsed.success ? parsed.data.daily : null;
    } catch {
      return null;
    }
  }

  async forecast(input: {
    lat: number;
    lng: number;
    dateISO: string;
  }): Promise<WeatherForecast | null> {
    let stale: string;
    try {
      stale = addDays(input.dateISO, 0);
    } catch {
      return null;
    }
    if (stale !== input.dateISO) return null;

    const diff = daysBetween(this.todayISO, input.dateISO);
    const fetchedAt = new Date().toISOString();

    if (diff >= 0 && diff <= FORECAST_LOOKAHEAD_DAYS) {
      const daily = await this.fetchDaily(
        this.forecastBase,
        "/v1/forecast",
        input.lat,
        input.lng,
        input.dateISO,
      );
      if (!daily) return null;
      return {
        date: input.dateISO,
        tempMaxC: daily.temperature_2m_max[0] ?? null,
        tempMinC: daily.temperature_2m_min[0] ?? null,
        precipitationMm: daily.precipitation_sum[0] ?? null,
        kind: "forecast",
        fetched_at: fetchedAt,
      };
    }

    const year = parseISODate(this.todayISO).getUTCFullYear();
    const dates: string[] = [];
    for (let offset = 1; offset <= 5; offset += 1) {
      const candidate = `${year - offset}${input.dateISO.slice(4)}`;
      try {
        parseISODate(candidate);
        dates.push(candidate);
      } catch {
        // Skipped invalid dates such as 29 February in a non-leap year.
      }
    }
    if (dates.length === 0) return null;

    const results = await Promise.all(
      dates.map((date) =>
        this.fetchDaily(this.archiveBase, "/v1/archive", input.lat, input.lng, date),
      ),
    );
    const usable = results.filter((daily): daily is NonNullable<typeof daily> => daily !== null);
    if (usable.length === 0) return null;

    return {
      date: input.dateISO,
      tempMaxC: round(average(usable.map((daily) => daily.temperature_2m_max[0]))),
      tempMinC: round(average(usable.map((daily) => daily.temperature_2m_min[0]))),
      precipitationMm: round(average(usable.map((daily) => daily.precipitation_sum[0]))),
      kind: "archive_average",
      fetched_at: fetchedAt,
    };
  }
}
