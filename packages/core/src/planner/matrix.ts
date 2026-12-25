/*
 * Travel matrix helpers + hub ordering: estimate fallback from coordinates and
 * nearest-neighbour followed by 2-opt on an open path (no return leg).
 */
import type { RouteMatrixResult, RouteLocation } from "../providers/routes";
import { haversineKm, type LatLng } from "./geo";

export type TravelMatrix = {
  ids: string[];
  minutes: number[][];
  source: "live" | "mixed" | "estimate";
};

export type MatrixOptions = {
  roadKmh?: number;
  detourFactor?: number;
};

const DEFAULT_ROAD_KMH = 45;
const DEFAULT_DETOUR_FACTOR = 1.3;

export function estimateMinutes(a: LatLng, b: LatLng, options: MatrixOptions = {}): number {
  const roadKmh = options.roadKmh ?? DEFAULT_ROAD_KMH;
  const detour = options.detourFactor ?? DEFAULT_DETOUR_FACTOR;
  if (haversineKm(a, b) === 0) return 0;
  return Math.max(1, Math.round((haversineKm(a, b) * detour * 60) / roadKmh));
}

export function estimateMatrix(input: {
  ids: string[];
  coordinates: LatLng[];
  options?: MatrixOptions;
}): TravelMatrix {
  const size = input.ids.length;
  const minutes: number[][] = Array.from({ length: size }, (_, i) =>
    Array.from({ length: size }, (_, j) =>
      i === j ? 0 : estimateMinutes(input.coordinates[i], input.coordinates[j], input.options),
    ),
  );
  return { ids: [...input.ids], minutes, source: "estimate" };
}

/**
 * Converts a provider matrix (seconds, null cells allowed) into travel minutes.
 * Null cells are estimated from coordinates; the source records any mixing.
 */
export function buildTravelMatrix(input: {
  ids: string[];
  coordinates: LatLng[];
  result: RouteMatrixResult | null;
  options?: MatrixOptions;
}): TravelMatrix {
  const size = input.ids.length;
  const result = input.result;
  if (
    !result ||
    result.ids.length !== size ||
    result.durationsSeconds.length !== size ||
    result.durationsSeconds.some((row) => row.length !== size)
  ) {
    return estimateMatrix(input);
  }

  const minutes: number[][] = Array.from({ length: size }, () => Array(size).fill(0));
  let estimatedCells = 0;
  for (let i = 0; i < size; i += 1) {
    for (let j = 0; j < size; j += 1) {
      if (i === j) continue;
      const seconds = result.durationsSeconds[i]?.[j];
      if (typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0) {
        minutes[i][j] = Math.max(1, Math.ceil(seconds / 60));
      } else {
        minutes[i][j] = estimateMinutes(input.coordinates[i], input.coordinates[j], input.options);
        estimatedCells += 1;
      }
    }
  }

  const source: TravelMatrix["source"] =
    estimatedCells === 0 ? "live" : estimatedCells >= size * (size - 1) ? "estimate" : "mixed";
  return { ids: [...input.ids], minutes, source };
}

function routeCost(matrix: TravelMatrix, order: number[]): number {
  let total = 0;
  for (let i = 0; i + 1 < order.length; i += 1) {
    total += matrix.minutes[order[i]][order[i + 1]];
  }
  return total;
}

function nearestNeighbour(matrix: TravelMatrix, start: number): number[] {
  const size = matrix.ids.length;
  const visited = new Set<number>([start]);
  const order = [start];
  let current = start;
  while (visited.size < size) {
    let best = -1;
    let bestCost = Number.POSITIVE_INFINITY;
    for (let candidate = 0; candidate < size; candidate += 1) {
      if (visited.has(candidate)) continue;
      const cost = matrix.minutes[current][candidate];
      if (cost < bestCost) {
        bestCost = cost;
        best = candidate;
      }
    }
    visited.add(best);
    order.push(best);
    current = best;
  }
  return order;
}

function twoOpt(matrix: TravelMatrix, initial: number[]): number[] {
  let order = [...initial];
  let bestCost = routeCost(matrix, order);
  let improved = true;
  let passes = 0;
  while (improved && passes < 50) {
    improved = false;
    passes += 1;
    for (let i = 0; i < order.length - 1; i += 1) {
      for (let j = i + 1; j < order.length; j += 1) {
        const candidate = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
        const cost = routeCost(matrix, candidate);
        if (cost + 1e-9 < bestCost) {
          order = candidate;
          bestCost = cost;
          improved = true;
        }
      }
    }
  }
  return order;
}

/** Nearest-neighbour + 2-opt ordering of every id covered by the matrix. */
export function orderStopsOptimised(matrix: TravelMatrix): { orderIds: string[]; cost: number } {
  const size = matrix.ids.length;
  if (size <= 1) return { orderIds: [...matrix.ids], cost: 0 };

  let bestOrder: number[] = [];
  let bestCost = Number.POSITIVE_INFINITY;
  for (let start = 0; start < size; start += 1) {
    const candidate = twoOpt(matrix, nearestNeighbour(matrix, start));
    const cost = routeCost(matrix, candidate);
    if (cost + 1e-9 < bestCost) {
      bestCost = cost;
      bestOrder = candidate;
    }
  }
  return { orderIds: bestOrder.map((index) => matrix.ids[index]), cost: bestCost };
}

/** Orders hubs (NN + 2-opt) using the supplied matrix or an estimated one. */
export function orderHubs<T extends { id: string; lat: number; lng: number }>(
  hubs: T[],
  matrix?: TravelMatrix | null,
): { order: T[]; matrix: TravelMatrix; cost: number } {
  const ids = hubs.map((hub) => hub.id);
  const usableMatrix =
    matrix && matrix.ids.length === hubs.length && ids.every((id, index) => matrix.ids[index] === id)
      ? matrix
      : estimateMatrix({
          ids,
          coordinates: hubs.map((hub) => ({ lat: hub.lat, lng: hub.lng })),
        });
  const { orderIds, cost } = orderStopsOptimised(usableMatrix);
  const byId = new Map(hubs.map((hub) => [hub.id, hub]));
  return {
    order: orderIds.map((id) => byId.get(id)).filter((hub): hub is T => Boolean(hub)),
    matrix: usableMatrix,
    cost,
  };
}

export function routeLocationsFromLatLngs(ids: string[], coordinates: LatLng[]): RouteLocation[] {
  return ids.map((id, index) => ({ id, lat: coordinates[index].lat, lng: coordinates[index].lng }));
}
