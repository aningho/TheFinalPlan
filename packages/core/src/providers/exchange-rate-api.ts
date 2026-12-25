/*
 * open.er-api.com v6 latest adapter. Serves a stored rate for 24 h, falls back
 * to the last stored rate on 429 or network errors, and exposes the required
 * "Rates By Exchange Rate API" attribution.
 */
import { z } from "zod";
import type { CurrencyProvider, FxResult, FxStore, StoredFxRate } from "./currency";
import type { UsageSink } from "./errors";

export const FX_ATTRIBUTION = "Rates By Exchange Rate API";
export const FX_ATTRIBUTION_URL = "https://www.exchangerate-api.com";

const responseSchema = z.object({
  result: z.string().optional(),
  rates: z.record(z.string(), z.number()),
});

const DEFAULT_TTL_HOURS = 24;

export type ExchangeRateApiOptions = {
  store: FxStore | null;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  ttlHours?: number;
  now?: () => number;
  timeoutMs?: number;
  onUsage?: UsageSink;
};

export class ExchangeRateApiProvider implements CurrencyProvider {
  readonly name = "exchange_rate_api";
  readonly attribution = FX_ATTRIBUTION;
  private store: FxStore | null;
  private fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  private ttlMs: number;
  private now: () => number;
  private timeoutMs: number;
  private onUsage?: UsageSink;

  constructor(options: ExchangeRateApiOptions) {
    this.store = options.store;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.ttlMs = (options.ttlHours ?? DEFAULT_TTL_HOURS) * 3_600_000;
    this.now = options.now ?? (() => Date.now());
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.onUsage = options.onUsage;
  }

  async getRate(base: string, quote: string): Promise<FxResult | null> {
    const from = base.trim().toUpperCase();
    const to = quote.trim().toUpperCase();
    const now = this.now();

    if (from === to) {
      return {
        base: from,
        quote: to,
        rate: 1,
        fetched_at: new Date(now).toISOString(),
        source: "live",
      };
    }

    const stored = this.store ? await this.store.read(from, to) : null;
    if (stored) {
      const age = now - Date.parse(stored.fetched_at);
      if (Number.isFinite(age) && age >= 0 && age < this.ttlMs) {
        return { ...stored, source: "stored" };
      }
    }

    let response: Response;
    try {
      response = await this.fetchImpl(`https://open.er-api.com/v6/latest/${from}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      return stored ? { ...stored, source: "stored" } : null;
    }
    if (this.onUsage) void this.onUsage({ provider: this.name, units: 1 });

    if (response.status === 429 || !response.ok) {
      return stored ? { ...stored, source: "stored" } : null;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return stored ? { ...stored, source: "stored" } : null;
    }
    const parsed = responseSchema.safeParse(payload);
    if (!parsed.success) {
      return stored ? { ...stored, source: "stored" } : null;
    }
    const rate = parsed.data.rates[to];
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
      return stored ? { ...stored, source: "stored" } : null;
    }

    const fresh: StoredFxRate = {
      base: from,
      quote: to,
      rate,
      fetched_at: new Date(now).toISOString(),
    };
    if (this.store) {
      try {
        await this.store.write(fresh);
      } catch {
        // A store failure must not block returning the freshly fetched rate.
      }
    }
    return { ...fresh, source: "live" };
  }
}

export class FakeCurrencyProvider implements CurrencyProvider {
  readonly name = "fake_currency";
  readonly attribution = FX_ATTRIBUTION;
  private rates: Record<string, number>;

  constructor(rates: Record<string, number> = {}) {
    this.rates = rates;
  }

  async getRate(base: string, quote: string): Promise<FxResult | null> {
    const key = `${base.toUpperCase()}:${quote.toUpperCase()}`;
    const rate = this.rates[key];
    if (rate === undefined) return null;
    return {
      base: base.toUpperCase(),
      quote: quote.toUpperCase(),
      rate,
      fetched_at: new Date().toISOString(),
      source: "live",
    };
  }
}
