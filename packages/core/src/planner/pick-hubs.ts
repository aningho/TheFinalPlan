/*
 * Picks the hub candidates from clusters: the largest clusters first, with
 * rating as the tie-breaker. Hub names come from the destination's hub hints
 * (database data) or a neutral numbered label — never a hardcoded city list.
 */
import { placeScore } from "./cluster";
import type { Cluster, PlannerHub, PlannerPlace } from "./types";

function clusterRating(cluster: Cluster, places: Map<string, PlannerPlace>): number {
  const rated = cluster.memberIds
    .map((id) => places.get(id))
    .filter((place): place is PlannerPlace => Boolean(place))
    .filter((place) => typeof place.rating === "number" && Number.isFinite(place.rating));
  if (rated.length === 0) return 0;
  return rated.reduce((sum, place) => sum + (place.rating as number), 0) / rated.length;
}

export function pickHubs(input: {
  clusters: Cluster[];
  count: number;
  places: Map<string, PlannerPlace>;
  hintNames?: string[];
}): PlannerHub[] {
  if (input.count <= 0 || input.clusters.length === 0) return [];

  const sorted = [...input.clusters].sort(
    (a, b) =>
      b.memberIds.length - a.memberIds.length ||
      clusterRating(b, input.places) - clusterRating(a, input.places) ||
      (a.memberIds[0] ?? "").localeCompare(b.memberIds[0] ?? ""),
  );

  const picked = sorted.slice(0, Math.min(input.count, sorted.length));
  const hints = (input.hintNames ?? []).map((name) => name.trim()).filter(Boolean);

  return picked.map((cluster, index) => {
    const members = cluster.memberIds
      .map((id) => input.places.get(id))
      .filter((place): place is PlannerPlace => Boolean(place));
    const top = [...members].sort(
      (a, b) => placeScore(b) - placeScore(a) || a.id.localeCompare(b.id),
    )[0];
    return {
      id: `hub-${index + 1}`,
      name: hints[index] ?? `Hub ${index + 1}`,
      centre: cluster.centre,
      centrePlaceId: top?.id ?? cluster.memberIds[0] ?? null,
      placeIds: [...cluster.memberIds].sort(),
      weight: cluster.memberIds.length,
    };
  });
}
