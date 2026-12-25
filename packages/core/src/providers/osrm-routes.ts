/*
 * OSRM table adapter kept as a switchable RoutesProvider (ROUTES_PROVIDER=osrm).
 * The public demo server is for light use only, so Google Routes stays default.
 */
import { ProviderError, type UsageSink } from "./errors";
import type { RouteLocation, RouteMatrixResult, RoutesProvider } from "./routes";

type OsrmPayload = {
  code?: string;
  durations?: (number | null)[][];
  distances?: (number | null)[][];
};

export type OsrmRoutesOptions = {
  baseUrl?: string;
  profile?: string;
  userAgent?: string;
  timeoutMs?: number;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  onUsage?: UsageSink;
};

export class OsrmRoutesProvider implements RoutesProvider {
  readonly name = "osrm";
  private baseUrl: string;
  private profile: string;
  private userAgent: string;
  private timeoutMs: number;
  private fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  private onUsage?: UsageSink;

  constructor(options: OsrmRoutesOptions = {}) {
    this.baseUrl = (options.baseUrl ?? "https://router.project-osrm.org").replace(/\/+$/, "");
    this.profile = options.profile ?? "driving";
    this.userAgent = options.userAgent ?? "tripbroker/1.0";
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.onUsage = options.onUsage;
  }

  async matrix(input: { locations: RouteLocation[] }): Promise<RouteMatrixResult> {
    const locations = input.locations;
    const ids = locations.map((location) => location.id);
    if (locations.length <= 1) {
      return {
        ids,
        durationsSeconds: locations.map(() => [0]),
        distancesMeters: locations.map(() => [0]),
      };
    }

    const path = locations.map((location) => `${location.lng},${location.lat}`).join(";");
    const url = `${this.baseUrl}/table/v1/${this.profile}/${path}?annotations=duration,distance`;

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "GET",
        headers: { "User-Agent": this.userAgent, Accept: "application/json" },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new ProviderError("network", "Could not reach the OSRM server.");
    }
    if (this.onUsage) {
      void this.onUsage({ provider: this.name, units: 1, meta: { points: locations.length } });
    }
    if (response.status === 429) {
      throw new ProviderError("rate_limited", "OSRM rate limit reached.", 429);
    }
    if (!response.ok) {
      throw new ProviderError("server_error", "OSRM is unavailable.", response.status);
    }

    let payload: OsrmPayload;
    try {
      payload = (await response.json()) as OsrmPayload;
    } catch {
      throw new ProviderError("bad_response", "OSRM returned unreadable JSON.");
    }
    if (payload.code !== "Ok" || !Array.isArray(payload.durations)) {
      throw new ProviderError("bad_response", "OSRM returned an unexpected shape.");
    }

    const clean = (matrix: (number | null)[][] | undefined) =>
      matrix
        ? matrix.map((row) =>
            row.map((cell) => (typeof cell === "number" && Number.isFinite(cell) ? cell : null)),
          )
        : null;

    return {
      ids,
      durationsSeconds: clean(payload.durations) ?? locations.map(() => locations.map(() => null)),
      distancesMeters: clean(payload.distances),
    };
  }
}
