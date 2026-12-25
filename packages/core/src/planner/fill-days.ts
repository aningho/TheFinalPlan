/*
 * Fills each day with activities for its hub: opening hours and the day window
 * are respected, at most maxActivitiesPerDay are chosen, and places are picked
 * deterministically by rating and review volume. The stored item name is our
 * own neutral label; the Google display name is hydrated separately.
 */
import type { PlanItem } from "../schemas/plan";
import { minutesToHhmm } from "../utils/time";
import { sortPlacesForVisit } from "./cluster";
import type { DayPlan, PlannerPlace } from "./types";

export type FillDaysHub = { id: string; name: string; activityPlaceIds: string[] };

export type FillDaysInput = {
  durationDays: number;
  hubs: FillDaysHub[];
  hubNights: Record<string, number>;
  places: Map<string, PlannerPlace>;
  maxActivitiesPerDay: number;
  dayStartMinutes: number;
  dayEndMinutes: number;
  activityVisitMinutes: number;
  activityTravelMinutes: number;
};

export function fillDays(input: FillDaysInput): DayPlan[] {
  const { durationDays } = input;
  if (!Number.isInteger(durationDays) || durationDays <= 0) return [];

  const ranges: Array<{ hub: FillDaysHub; from: number; to: number }> = [];
  let nextDay = 1;
  input.hubs.forEach((hub, index) => {
    if (nextDay > durationDays) return;
    const isLast = index === input.hubs.length - 1;
    const nights = Math.max(0, input.hubNights[hub.id] ?? 0);
    const remainingDays = durationDays - nextDay + 1;
    const span = Math.min(isLast ? remainingDays : Math.max(1, nights + 1), remainingDays);
    ranges.push({ hub, from: nextDay, to: nextDay + span - 1 });
    nextDay += span;
  });
  if (ranges.length > 0 && nextDay <= durationDays) {
    ranges[ranges.length - 1].to = durationDays;
  }

  const remaining = new Map<string, PlannerPlace[]>();
  for (const hub of input.hubs) {
    const pool = hub.activityPlaceIds
      .map((id) => input.places.get(id))
      .filter((place): place is PlannerPlace => Boolean(place));
    remaining.set(hub.id, sortPlacesForVisit(pool));
  }

  const days: DayPlan[] = [];
  for (let dayNumber = 1; dayNumber <= durationDays; dayNumber += 1) {
    const range = ranges.find((entry) => dayNumber >= entry.from && dayNumber <= entry.to) ?? null;
    const hub = range?.hub ?? null;
    const items: PlanItem[] = [];

    if (hub) {
      const pool = remaining.get(hub.id) ?? [];
      let clock = input.dayStartMinutes;
      let picked = 0;
      const skipped = new Set<string>();

      for (const place of [...pool]) {
        if (picked >= input.maxActivitiesPerDay) break;
        if (skipped.has(place.id)) continue;

        const travel = picked > 0 ? input.activityTravelMinutes : 0;
        let start = clock + travel;
        if (place.openMinutes !== null && place.openMinutes !== undefined && start < place.openMinutes) {
          start = place.openMinutes;
        }
        const end = start + input.activityVisitMinutes;
        if (place.closeMinutes !== null && place.closeMinutes !== undefined && end > place.closeMinutes) {
          skipped.add(place.id);
          continue;
        }
        if (end > input.dayEndMinutes) {
          skipped.add(place.id);
          continue;
        }

        items.push({
          dayNumber,
          position: picked,
          slot: null,
          kind: "activity",
          placeId: place.id,
          name: "Activity",
          notes: null,
          hubId: hub.id,
          hubName: hub.name,
          startTime: minutesToHhmm(start),
          endTime: minutesToHhmm(end),
          price: null,
        });
        clock = end;
        picked += 1;
        const index = pool.findIndex((entry) => entry.id === place.id);
        if (index >= 0) pool.splice(index, 1);
      }
    }

    days.push({
      dayNumber,
      dateOffset: dayNumber - 1,
      hubId: hub?.id ?? null,
      hubName: hub?.name ?? null,
      title: null,
      summary: null,
      items,
    });
  }

  return days;
}
