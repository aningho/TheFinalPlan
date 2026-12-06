import { normalizeName } from "@/lib/places/clean";
import { toPublicPlace } from "@/lib/places/build-plan";
import type { PlannedDay, PlacePoolItem } from "@/lib/places/types";
import type { DayPlan, ItineraryItem, PlanPlace, TripPlanContent } from "@/lib/schemas/plan";

export type AllowedStop = {
  key: string;
  name: string;
  place: PlacePoolItem | null;
  generic: boolean;
  extraKind?: string;
};

export function stopKey(name: string): string {
  return normalizeName(name);
}

export function allowedStopsForDay(day: PlannedDay): AllowedStop[] {
  const stops: AllowedStop[] = [];
  for (const place of day.places) {
    stops.push({
      key: stopKey(place.name),
      name: place.name,
      place,
      generic: false,
    });
  }
  for (const extra of day.extras) {
    stops.push({
      key: stopKey(extra.name),
      name: extra.name,
      place: extra.place
        ? { ...extra.place, types: [], primaryType: null }
        : null,
      generic: extra.generic,
      extraKind: extra.kind,
    });
  }
  return stops;
}

export function placePayloadFor(day: PlannedDay) {
  return {
    day: day.day,
    availability: day.availability,
    touristPlaces: day.places.map((place) => ({
      placeId: place.placeId,
      name: place.name,
      address: place.address,
      rating: place.rating,
      reviewsCount: place.reviewsCount,
      openingHours: place.openingHours ?? null,
    })),
    extras: day.extras.map((extra) => ({
      kind: extra.kind,
      name: extra.name,
      generic: extra.generic,
      reason: extra.reason,
    })),
  };
}

function daytimeItem(
  day: number,
  place: PlacePoolItem,
  start: string,
  end: string,
): ItineraryItem {
  return {
    id: `placed-${day}-${place.placeId.replace(/[^a-zA-Z0-9]/g, "").slice(-8)}`,
    startTime: start,
    endTime: end,
    place: place.name,
    type: "attraction",
    lat: null,
    lng: null,
    travelTimeToNext: null,
    transportMode: "Walking",
    cost: { amount: 0, currency: "INR", kind: "estimate" },
    tip: "A real place from the provided Google Places list. Confirm opening hours before you go.",
    alternatives: [],
    placeId: place.placeId,
    generic: false,
  };
}

export function applyKnownPlaceMetadata(
  day: DayPlan,
  stops: AllowedStop[],
): DayPlan {
  const byKey = new Map(stops.map((stop) => [stop.key, stop]));
  return {
    ...day,
    items: day.items.map((item) => {
      if (item.type !== "attraction") return item;
      const match = byKey.get(stopKey(item.place));
      if (!match) return item;
      return {
        ...item,
        place: match.name,
        placeId: match.place?.placeId,
        generic: match.generic,
        lat: null,
        lng: null,
      };
    }),
  };
}

export function enforcePlaceStopRules(
  content: TripPlanContent,
  planned: PlannedDay[],
  ageRule: "kids" | "seniors" | "adults",
): { content: TripPlanContent; problems: string[] } {
  const problems: string[] = [];
  const seen = new Map<string, number>();

  const days = content.days.map((day) => {
    const plannedDay = planned.find((candidate) => candidate.day === day.day);
    const stops = plannedDay ? allowedStopsForDay(plannedDay) : [];
    const allowedKeys = new Set(stops.map((stop) => stop.key));
    const knownNames = new Set(stops.flatMap((stop) => [stop.key, stopKey(stop.name)]));

    const items = day.items.filter((item) => {
      if (item.type !== "attraction") return true;
      if (item.placeId) {
        const previous = seen.get(item.placeId);
        if (previous !== undefined) {
          problems.push(`Day ${day.day}: ${item.place} repeats a place from day ${previous}.`);
          return false;
        }
        seen.set(item.placeId, day.day);
      }
      if (ageRule !== "adults" && /\b(bar|pub|club|nightclub|cocktail|brewery)\b/i.test(item.place)) {
        problems.push(`Day ${day.day}: "${item.place}" is nightlife but the age rule forbids it.`);
        return false;
      }
      if (!plannedDay) return true;
      if (knownNames.has(stopKey(item.place))) return true;
      if (item.generic) return true;
      if (/\b(generic|local|nearby|around|a good|a popular|a quiet)\b/i.test(item.place)) return true;
      if (!allowedKeys.has(stopKey(item.place))) {
        problems.push(`Day ${day.day}: "${item.place}" is not one of the provided places.`);
        return false;
      }
      return true;
    });

    return { ...day, items };
  });

  return { content: { ...content, days }, problems };
}

export function fillDayFromPlan(day: DayPlan, planned: PlannedDay): DayPlan {
  const present = new Set(
    day.items.filter((item) => item.type === "attraction").map((item) => stopKey(item.place)),
  );
  const missing = planned.places.filter((place) => !present.has(stopKey(place.name)));
  if (!missing.length) return day;

  const items = [...day.items];
  const slots = ["15:00", "17:30", "11:30", "09:30", "14:30"];
  missing.forEach((place, index) => {
    const start = slots[index % slots.length];
    const [hour, minute] = start.split(":").map(Number);
    const endMinutes = hour * 60 + minute + 60;
    const end = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
    items.push(daytimeItem(day.day, place, start, end));
  });

  return {
    ...day,
    items: items.sort((a, b) => a.startTime.localeCompare(b.startTime)),
  };
}

export function collectPlanPlaces(content: TripPlanContent): PlanPlace[] {
  return content.days.flatMap((day) =>
    day.items
      .filter((item) => item.type === "attraction" && item.placeId)
      .map((item) => ({
        placeId: item.placeId as string,
        name: item.place,
        rank: null,
        reviewsCount: null,
        rating: null,
        address: "",
        source: "google_places",
        generic: item.generic ?? false,
      })),
  );
}

export function publicBackups(backups: PlacePoolItem[]) {
  return backups.map(toPublicPlace);
}
