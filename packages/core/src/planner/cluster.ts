/*
 * Coordinate-only clustering (union-find components within a radius). No city
 * list or destination data is hardcoded; thresholds come from settings.
 */
import { haversineKm, medianPoint } from "./geo";
import type { Cluster, PlannerPlace } from "./types";

export function placeScore(place: PlannerPlace): number {
  const rating = place.rating ?? 0;
  const reviews = Math.max(0, place.userRatingCount ?? 0);
  const hasRating = place.rating !== null && place.rating !== undefined ? 1 : 0;
  return rating * Math.log10(1 + reviews) + hasRating;
}

export function sortPlacesForVisit(places: PlannerPlace[]): PlannerPlace[] {
  return [...places].sort(
    (a, b) =>
      placeScore(b) - placeScore(a) ||
      (b.rating ?? 0) - (a.rating ?? 0) ||
      (b.userRatingCount ?? 0) - (a.userRatingCount ?? 0) ||
      a.id.localeCompare(b.id),
  );
}

function averageRating(places: PlannerPlace[]): number {
  const rated = places.filter(
    (place) => typeof place.rating === "number" && Number.isFinite(place.rating),
  );
  if (rated.length === 0) return 0;
  return rated.reduce((sum, place) => sum + (place.rating as number), 0) / rated.length;
}

/**
 * Groups places whose coordinates are within radiusKm of each other, keeps
 * components of at least minPlaces places (falling back to all components when
 * none qualify), and returns deterministic ids sorted by size then rating.
 */
export function clusterPlaces(
  places: PlannerPlace[],
  options: { radiusKm: number; minPlaces: number },
): Cluster[] {
  const usable = places.filter(
    (place) =>
      Number.isFinite(place.lat) &&
      Number.isFinite(place.lng) &&
      place.lat >= -90 &&
      place.lat <= 90 &&
      place.lng >= -180 &&
      place.lng <= 180,
  );
  if (usable.length === 0) return [];

  const sorted = [...usable].sort((a, b) => a.id.localeCompare(b.id));
  const parent = sorted.map((_, index) => index);
  const find = (index: number): number => {
    let current = index;
    while (parent[current] !== current) {
      parent[current] = parent[parent[current]];
      current = parent[current];
    }
    return current;
  };
  const union = (a: number, b: number): void => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA === rootB) return;
    if (rootA < rootB) parent[rootB] = rootA;
    else parent[rootA] = rootB;
  };

  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      if (haversineKm(sorted[i], sorted[j]) <= options.radiusKm) union(i, j);
    }
  }

  const groups = new Map<number, string[]>();
  sorted.forEach((place, index) => {
    const root = find(index);
    groups.set(root, [...(groups.get(root) ?? []), place.id]);
  });

  const byId = new Map(sorted.map((place) => [place.id, place]));
  let components = [...groups.values()].map((memberIds) => {
    const members = [...memberIds].sort();
    const memberPlaces = members
      .map((id) => byId.get(id))
      .filter((place): place is PlannerPlace => Boolean(place));
    return {
      memberIds: members,
      centre: medianPoint(memberPlaces) ?? { lat: 0, lng: 0 },
      weight: members.length,
      rating: averageRating(memberPlaces),
    };
  });

  const big = components.filter((component) => component.memberIds.length >= options.minPlaces);
  if (big.length > 0) components = big;

  components.sort(
    (a, b) =>
      b.memberIds.length - a.memberIds.length ||
      b.rating - a.rating ||
      a.memberIds[0].localeCompare(b.memberIds[0]),
  );

  return components.map((component, index) => ({
    id: `cluster-${index + 1}`,
    memberIds: component.memberIds,
    centre: component.centre,
    weight: component.weight,
  }));
}
