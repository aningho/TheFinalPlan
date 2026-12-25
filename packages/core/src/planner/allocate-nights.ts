/*
 * Allocates nights across ordered hubs: at least one night each, the rest
 * distributed by weight using largest remainder, so the total always matches.
 */
export function allocateNights(
  hubs: Array<{ id: string; weight: number }>,
  totalNights: number,
): Array<{ hubId: string; nights: number }> {
  if (hubs.length === 0) return [];
  if (totalNights <= 0) return hubs.map((hub) => ({ hubId: hub.id, nights: 0 }));

  if (totalNights < hubs.length) {
    return hubs.map((hub, index) => ({
      hubId: hub.id,
      nights: index < totalNights ? 1 : 0,
    }));
  }

  const base = hubs.map(() => 1);
  let remaining = totalNights - hubs.length;
  const weights = hubs.map((hub) => (Number.isFinite(hub.weight) && hub.weight > 0 ? hub.weight : 1));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  const exact = weights.map((weight) => (remaining * weight) / totalWeight);
  const floors = exact.map((value) => Math.floor(value));
  floors.forEach((value, index) => {
    base[index] += value;
  });
  remaining = remaining - floors.reduce((sum, value) => sum + value, 0);

  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);

  for (const entry of order) {
    if (remaining <= 0) break;
    base[entry.index] += 1;
    remaining -= 1;
  }

  return hubs.map((hub, index) => ({ hubId: hub.id, nights: base[index] }));
}
