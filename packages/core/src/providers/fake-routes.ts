/*
 * Fake RoutesProvider for unit tests: returns a fixed durations matrix.
 */
import type { RouteLocation, RouteMatrixResult, RoutesProvider } from "./routes";

export class FakeRoutesProvider implements RoutesProvider {
  readonly name = "fake_routes";
  durationsSeconds: (number | null)[][];
  distancesMeters: (number | null)[][] | null;
  calls = 0;

  constructor(options: {
    durationsSeconds: (number | null)[][];
    distancesMeters?: (number | null)[][] | null;
  }) {
    this.durationsSeconds = options.durationsSeconds;
    this.distancesMeters = options.distancesMeters ?? null;
  }

  async matrix(input: { locations: RouteLocation[] }): Promise<RouteMatrixResult> {
    this.calls += 1;
    return {
      ids: input.locations.map((location) => location.id),
      durationsSeconds: this.durationsSeconds,
      distancesMeters: this.distancesMeters,
    };
  }
}
