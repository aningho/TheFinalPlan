/*
 * Google Routes computeRouteMatrix adapter (default RoutesProvider).
 * Uses TRAFFIC_UNAWARE and lat/lng waypoints, batches at 25 origins x 25
 * destinations (625 elements), and tolerates null cells instead of guessing.
 */
import { ProviderError, type UsageSink } from "./errors";
import type { RouteLocation, RouteMatrixResult, RoutesProvider } from "./routes";

const MATRIX_URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";
const FIELD_MASK =
  "originIndex,destinationIndex,duration,distanceMeters,status,condition";
const MAX_BATCH = 25;

type MatrixEntry = {
  originIndex?: number;
  destinationIndex?: number;
  duration?: string;
  distanceMeters?: number;
  condition?: string;
  status?: { code?: number };
};

function secondsOf(duration: string | undefined): number | null {
  if (!duration) return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(duration.trim());
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

export type GoogleRoutesOptions = {
  apiKey: string;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  onUsage?: UsageSink;
  timeoutMs?: number;
};

export class GoogleRoutesProvider implements RoutesProvider {
  readonly name = "google_routes";
  private apiKey: string;
  private fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  private onUsage?: UsageSink;
  private timeoutMs: number;

  constructor(options: GoogleRoutesOptions) {
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.onUsage = options.onUsage;
    this.timeoutMs = options.timeoutMs ?? 12_000;
  }

  private report(batch: number, elements: number): void {
    if (!this.onUsage) return;
    void this.onUsage({
      provider: this.name,
      units: 1,
      meta: { batch, elements },
    });
  }

  private waypoint(location: RouteLocation) {
    return {
      waypoint: {
        location: { latLng: { latitude: location.lat, longitude: location.lng } },
      },
    };
  }

  async matrix(input: { locations: RouteLocation[] }): Promise<RouteMatrixResult> {
    const locations = input.locations;
    const size = locations.length;
    const durations: (number | null)[][] = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => null),
    );
    const distances: (number | null)[][] = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => null),
    );
    if (size <= 1) {
      return {
        ids: locations.map((location) => location.id),
        durationsSeconds: durations,
        distancesMeters: distances,
      };
    }

    let batchIndex = 0;
    for (let originStart = 0; originStart < size; originStart += MAX_BATCH) {
      const originSlice = locations.slice(originStart, originStart + MAX_BATCH);
      for (let destStart = 0; destStart < size; destStart += MAX_BATCH) {
        const destSlice = locations.slice(destStart, destStart + MAX_BATCH);
        batchIndex += 1;

        let response: Response;
        try {
          response = await this.fetchImpl(MATRIX_URL, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Goog-Api-Key": this.apiKey,
              "X-Goog-FieldMask": FIELD_MASK,
            },
            body: JSON.stringify({
              origins: originSlice.map((location) => this.waypoint(location)),
              destinations: destSlice.map((location) => this.waypoint(location)),
              travelMode: "DRIVE",
              routingPreference: "TRAFFIC_UNAWARE",
            }),
            signal: AbortSignal.timeout(this.timeoutMs),
          });
        } catch {
          // Network failure leaves null cells; other batches still run.
          this.report(batchIndex, originSlice.length * destSlice.length);
          continue;
        }
        this.report(batchIndex, originSlice.length * destSlice.length);

        if (response.status === 429) {
          throw new ProviderError("rate_limited", "Google Routes rate limit reached.", 429);
        }
        if (!response.ok) continue;

        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          continue;
        }
        if (!Array.isArray(payload)) continue;

        for (const raw of payload as MatrixEntry[]) {
          const oi = raw.originIndex ?? 0;
          const di = raw.destinationIndex ?? 0;
          const gi = originStart + oi;
          const gj = destStart + di;
          if (gi >= size || gj >= size) continue;
          const okStatus =
            raw.status?.code === undefined || raw.status.code === 0;
          if (!okStatus || raw.condition === "ROUTE_NOT_FOUND") continue;
          const seconds = secondsOf(raw.duration);
          if (seconds !== null) durations[gi][gj] = seconds;
          if (typeof raw.distanceMeters === "number") distances[gi][gj] = raw.distanceMeters;
        }
      }
    }

    return {
      ids: locations.map((location) => location.id),
      durationsSeconds: durations,
      distancesMeters: distances,
    };
  }
}
