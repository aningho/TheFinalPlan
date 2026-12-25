/*
 * RoutesProvider interface: returns a duration/distance matrix between
 * locations. Null cells are allowed; the planner falls back to estimates.
 */
export type RouteLocation = { id: string; lat: number; lng: number };

export type RouteMatrixResult = {
  ids: string[];
  durationsSeconds: (number | null)[][];
  distancesMeters: (number | null)[][] | null;
};

export interface RoutesProvider {
  readonly name: string;
  matrix(input: { locations: RouteLocation[] }): Promise<RouteMatrixResult>;
}
