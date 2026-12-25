/*
 * Pure planner algorithm tests: clustering, hub picking, ordering, nights,
 * transfer mode, day filling (opening hours / caps) and meal slots.
 */
import { describe, expect, it } from "vitest";
import { addMealSlots } from "../src/planner/add-meal-slots";
import { allocateNights } from "../src/planner/allocate-nights";
import { clusterPlaces } from "../src/planner/cluster";
import { fillDays } from "../src/planner/fill-days";
import { haversineKm } from "../src/planner/geo";
import { buildTravelMatrix, orderHubs, orderStopsOptimised } from "../src/planner/matrix";
import { pickHubs } from "../src/planner/pick-hubs";
import { chooseTransferMode } from "../src/planner/transfer-mode";
import type { PlannerPlace } from "../src/planner/types";

function place(
  id: string,
  lat: number,
  lng: number,
  extra: Partial<PlannerPlace> = {},
): PlannerPlace {
  return { id, lat, lng, rating: 4.4, userRatingCount: 500, ...extra };
}

describe("clusterPlaces", () => {
  it("groups nearby places and separates distant ones", () => {
    const places = [
      place("a", 21.0, 105.8),
      place("b", 21.005, 105.805),
      place("c", 21.01, 105.81),
      place("d", 16.05, 108.2),
      place("e", 16.055, 108.21),
    ];
    const clusters = clusterPlaces(places, { radiusKm: 2, minPlaces: 2 });
    expect(clusters).toHaveLength(2);
    expect(clusters[0].memberIds).toEqual(["a", "b", "c"]);
    expect(clusters[1].memberIds).toEqual(["d", "e"]);
    expect(clusters[0].id).toBe("cluster-1");
    expect(clusters[0].weight).toBe(3);
  });

  it("is deterministic regardless of input order", () => {
    const places = [place("b", 21.005, 105.805), place("a", 21.0, 105.8), place("c", 30, 120)];
    const first = clusterPlaces(places, { radiusKm: 2, minPlaces: 2 });
    const second = clusterPlaces([...places].reverse(), { radiusKm: 2, minPlaces: 2 });
    expect(first).toEqual(second);
  });

  it("falls back to small components when nothing meets minPlaces", () => {
    const clusters = clusterPlaces([place("a", 21, 105.8), place("b", 40, 100)], {
      radiusKm: 2,
      minPlaces: 3,
    });
    expect(clusters).toHaveLength(2);
  });
});

describe("pickHubs", () => {
  it("picks the requested count and uses destination hint names", () => {
    const places = new Map<string, PlannerPlace>([
      ["a", place("a", 21, 105.8)],
      ["b", place("b", 21.01, 105.81)],
      ["c", place("c", 16, 108)],
      ["d", place("d", 16.01, 108.01)],
    ]);
    const clusters = clusterPlaces([...places.values()], { radiusKm: 2, minPlaces: 2 });
    const hubs = pickHubs({
      clusters,
      count: 1,
      places,
      hintNames: ["Hint Town"],
    });
    expect(hubs).toHaveLength(1);
    expect(hubs[0].name).toBe("Hint Town");
    expect(hubs[0].placeIds).toHaveLength(2);
    expect(hubs[0].placeIds).toContain(hubs[0].centrePlaceId);
  });
});

describe("travel matrix and hub ordering", () => {
  const coords = [
    { lat: 0, lng: 0 },
    { lat: 0, lng: 1 },
    { lat: 0, lng: 2 },
    { lat: 0, lng: 3 },
  ];
  const ids = ["a", "b", "c", "d"];

  it("estimates missing cells and converts live seconds to minutes", () => {
    const result = {
      ids,
      durationsSeconds: [
        [0, 600, null, null],
        [600, 0, 600, null],
        [null, 600, 0, 600],
        [null, null, 600, 0],
      ],
      distancesMeters: null,
    };
    const matrix = buildTravelMatrix({ ids, coordinates: coords, result });
    expect(matrix.source).toBe("mixed");
    expect(matrix.minutes[0][1]).toBe(10);
    expect(matrix.minutes[2][3]).toBe(10);
    expect(matrix.minutes[0][3]).toBeGreaterThan(0);
  });

  it("orders hubs with nearest-neighbour plus 2-opt", () => {
    const hubs = ids.map((id, index) => ({
      id,
      lat: coords[index].lat,
      lng: coords[index].lng,
    }));
    const matrix = buildTravelMatrix({ ids, coordinates: coords, result: null });
    const ordered = orderHubs(hubs, matrix);
    expect(ordered.order.length).toBe(4);
    const orderIds = ordered.order.map((hub) => hub.id).join("");
    expect(["abcd", "dcba"]).toContain(orderIds);
    const shuffled = orderStopsOptimised({
      ids,
      minutes: matrix.minutes,
      source: matrix.source,
    });
    expect(shuffled.cost).toBeLessThanOrEqual(
      matrix.minutes[0][1] + matrix.minutes[1][2] + matrix.minutes[2][3] + 1e-6,
    );
  });
});

describe("allocateNights", () => {
  it("gives every hub at least one night and sums to the total", () => {
    const allocation = allocateNights(
      [
        { id: "h1", weight: 3 },
        { id: "h2", weight: 2 },
        { id: "h3", weight: 1 },
      ],
      5,
    );
    expect(allocation.reduce((sum, entry) => sum + entry.nights, 0)).toBe(5);
    expect(allocation.every((entry) => entry.nights >= 1)).toBe(true);
    expect(allocation[0].nights).toBeGreaterThanOrEqual(allocation[2].nights);
  });

  it("handles fewer nights than hubs", () => {
    const allocation = allocateNights([{ id: "h1", weight: 1 }, { id: "h2", weight: 1 }], 1);
    expect(allocation).toEqual([
      { hubId: "h1", nights: 1 },
      { hubId: "h2", nights: 0 },
    ]);
  });
});

describe("chooseTransferMode", () => {
  const thresholds = [
    { mode: "car" as const, max_km: 80 },
    { mode: "bus" as const, max_km: 250 },
    { mode: "train" as const, max_km: 600 },
    { mode: "flight" as const, max_km: 20000 },
  ];
  it("picks the first threshold that covers the distance", () => {
    expect(chooseTransferMode(50, thresholds)).toBe("car");
    expect(chooseTransferMode(200, thresholds)).toBe("bus");
    expect(chooseTransferMode(500, thresholds)).toBe("train");
    expect(chooseTransferMode(1200, thresholds)).toBe("flight");
  });
});

describe("fillDays + addMealSlots", () => {
  const places = new Map<string, PlannerPlace>([
    ["a1", place("a1", 21, 105.8, { openMinutes: 540, closeMinutes: 1080, rating: 4.9 })],
    ["a2", place("a2", 21.01, 105.81, { rating: 4.5 })],
    ["a3", place("a3", 21.02, 105.82, { rating: 4.3 })],
    ["closed", place("closed", 21.03, 105.83, { openMinutes: 600, closeMinutes: 630, rating: 5 })],
    ["r1", place("r1", 21.01, 105.81, { types: ["restaurant"] })],
    ["r2", place("r2", 21.02, 105.82, { types: ["restaurant"], rating: 4.8 })],
  ]);

  it("respects max activities per day, opening hours and labels", () => {
    const days = fillDays({
      durationDays: 3,
      hubs: [{ id: "h1", name: "Hub One", activityPlaceIds: ["a1", "a2", "a3", "closed"] }],
      hubNights: { h1: 2 },
      places,
      maxActivitiesPerDay: 2,
      dayStartMinutes: 9 * 60,
      dayEndMinutes: 21 * 60,
      activityVisitMinutes: 90,
      activityTravelMinutes: 15,
    });
    expect(days).toHaveLength(3);
    expect(days.every((day) => day.hubId === "h1")).toBe(true);
    expect(days[0].items.length).toBeLessThanOrEqual(2);
    const ids = days.flatMap((day) => day.items.map((item) => item.placeId));
    expect(ids).not.toContain("closed");
    expect(ids.length).toBe(3);
    for (const item of days.flatMap((day) => day.items)) {
      expect(item.name).toBe("Activity");
      expect(item.startTime).toBeDefined();
    }
  });

  it("adds breakfast, lunch and dinner with real restaurant place ids", () => {
    const days = fillDays({
      durationDays: 2,
      hubs: [{ id: "h1", name: "Hub One", activityPlaceIds: ["a1"] }],
      hubNights: { h1: 1 },
      places,
      maxActivitiesPerDay: 1,
      dayStartMinutes: 9 * 60,
      dayEndMinutes: 21 * 60,
      activityVisitMinutes: 90,
      activityTravelMinutes: 15,
    });
    const withMeals = addMealSlots({
      days,
      restaurantsByHub: new Map([
        ["h1", [places.get("r1")!, places.get("r2")!]],
      ]),
      mealSlotTimes: { breakfast: "08:00", lunch: "12:30", dinner: "19:00" },
    });
    const meals = withMeals[0].items.filter((item) => item.kind === "meal");
    expect(meals.map((meal) => meal.mealType)).toEqual(["breakfast", "lunch", "dinner"]);
    expect(meals.every((meal) => meal.placeId !== null)).toBe(true);
    const positions = withMeals[0].items.map((item) => item.position);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("still adds meal slots without a restaurant (no invented place)", () => {
    const days = [
      {
        dayNumber: 1,
        dateOffset: 0,
        hubId: "h1",
        hubName: "Hub One",
        title: null,
        summary: null,
        items: [],
      },
    ];
    const withMeals = addMealSlots({
      days,
      restaurantsByHub: new Map(),
      mealSlotTimes: { breakfast: "08:00", lunch: "12:30", dinner: "19:00" },
    });
    expect(withMeals[0].items).toHaveLength(3);
    expect(withMeals[0].items.every((item) => item.placeId === null)).toBe(true);
  });
});

describe("haversineKm", () => {
  it("is zero for the same point and symmetric", () => {
    expect(haversineKm({ lat: 10, lng: 10 }, { lat: 10, lng: 10 })).toBe(0);
    expect(haversineKm({ lat: 10, lng: 10 }, { lat: 11, lng: 11 })).toBeCloseTo(
      haversineKm({ lat: 11, lng: 11 }, { lat: 10, lng: 10 }),
      6,
    );
  });
});
