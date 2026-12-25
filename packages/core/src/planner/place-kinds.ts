/*
 * Generic Google Places type classification. These are Google's type strings,
 * not destination data; they let the planner tell restaurants, hotels and
 * sights apart without any hardcoded city list.
 */
import type { PlannerPlace } from "./types";

const LODGING_TYPES = new Set([
  "lodging",
  "hotel",
  "resort_hotel",
  "hostel",
  "motel",
  "bed_and_breakfast",
  "guest_house",
  "inn",
  "campground",
  "camping_cabin",
]);

const FOOD_TYPES = new Set([
  "restaurant",
  "cafe",
  "bakery",
  "bar",
  "meal_takeaway",
  "meal_delivery",
  "fast_food_restaurant",
  "coffee_shop",
  "ice_cream_shop",
  "food_court",
  "sandwich_shop",
  "pizza_restaurant",
  "seafood_restaurant",
  "vegetarian_restaurant",
  "vegan_restaurant",
  "breakfast_restaurant",
  "brunch_restaurant",
  "diner",
]);

function allTypes(place: Pick<PlannerPlace, "types" | "primaryType">): string[] {
  const types = [...(place.types ?? [])];
  if (place.primaryType) types.push(place.primaryType);
  return types;
}

export function isLodgingPlace(place: Pick<PlannerPlace, "types" | "primaryType">): boolean {
  return allTypes(place).some((type) => LODGING_TYPES.has(type));
}

export function isFoodPlace(place: Pick<PlannerPlace, "types" | "primaryType">): boolean {
  return allTypes(place).some((type) => FOOD_TYPES.has(type));
}

export function isActivityPlace(place: Pick<PlannerPlace, "types" | "primaryType">): boolean {
  return !isLodgingPlace(place) && !isFoodPlace(place);
}
