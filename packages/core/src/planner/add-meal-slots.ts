/*
 * Adds breakfast, lunch and dinner slots to each day, choosing real
 * restaurants from the hub pool by rating and review volume. When a hub has no
 * restaurant candidate the slot is still added without a place_id (never an
 * invented business).
 */
import type { MealType, PlanDay, PlanItem } from "../schemas/plan";
import { sortPlacesForVisit } from "./cluster";
import type { PlannerPlace } from "./types";

const MEAL_ORDER: MealType[] = ["breakfast", "lunch", "dinner"];
const MEAL_LABELS: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
};

export type AddMealSlotsInput = {
  days: PlanDay[];
  restaurantsByHub: Map<string, PlannerPlace[]>;
  mealSlotTimes: Record<string, string>;
  fallbackRestaurants?: PlannerPlace[];
};

export function addMealSlots(input: AddMealSlotsInput): PlanDay[] {
  const cursors = new Map<string, number>();

  return input.days.map((day) => {
    const hubId = day.hubId ?? null;
    const hubName = day.hubName ?? null;
    const key = hubId ?? "__no_hub__";
    const candidates = sortPlacesForVisit(
      (hubId ? input.restaurantsByHub.get(hubId) : undefined) ??
        input.fallbackRestaurants ??
        [],
    );
    let cursor = cursors.get(key) ?? 0;

    const mealItems: PlanItem[] = [];
    for (const meal of MEAL_ORDER) {
      const time = input.mealSlotTimes[meal];
      if (!time) throw new Error(`Missing meal slot time for ${meal}`);
      let place: PlannerPlace | null = null;
      if (candidates.length > 0) {
        place = candidates[cursor % candidates.length];
        cursor += 1;
      }
      mealItems.push({
        dayNumber: day.dayNumber,
        position: 0,
        slot: meal,
        kind: "meal",
        placeId: place?.id ?? null,
        name: MEAL_LABELS[meal],
        notes: null,
        hubId,
        hubName,
        mealType: meal,
        startTime: time,
        endTime: null,
        price: null,
      });
    }
    cursors.set(key, cursor);

    const combined = [...day.items, ...mealItems]
      .map((item, index) => ({ item, index }))
      .sort(
        (a, b) =>
          (a.item.startTime ?? "99:99").localeCompare(b.item.startTime ?? "99:99") ||
          a.index - b.index,
      )
      .map((entry, position) => ({ ...entry.item, position }));

    return { ...day, hubId, hubName, items: combined };
  });
}
