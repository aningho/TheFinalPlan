/*
 * Tests for the user-site booking-item seed builder: hotels, transfers and
 * activities become manual booking items with dates relative to the start date.
 */
import { describe, expect, it } from "vitest";
import { tripPlanSchema } from "@tripbroker/core";
import { buildBookingItems } from "../../apps/web/src/lib/request-items";

const plan = tripPlanSchema.parse({
  id: "plan-1",
  destinationId: "dest-1",
  destinationName: "Testland",
  durationDays: 3,
  mode: "normal",
  status: "published",
  version: 2,
  title: "A test trip",
  days: [
    {
      dayNumber: 1,
      dateOffset: 0,
      hubName: "North Hub",
      items: [
        { dayNumber: 1, position: 0, kind: "activity", name: "Activity", placeId: "a1", hubName: "North Hub" },
        { dayNumber: 1, position: 1, kind: "meal", name: "Lunch", mealType: "lunch", placeId: "r1" },
      ],
    },
    {
      dayNumber: 2,
      dateOffset: 1,
      hubName: "North Hub",
      items: [],
    },
    {
      dayNumber: 3,
      dateOffset: 2,
      hubName: "South Hub",
      items: [{ dayNumber: 3, position: 0, kind: "activity", name: "Activity", placeId: "b1", hubName: "South Hub" }],
    },
  ],
  hotelsStay: [
    { hubId: "h1", hubName: "North Hub", checkInOffset: 0, checkOutOffset: 2 },
  ],
  transfers: [
    { fromHubName: "North Hub", toHubName: "South Hub", mode: "train", fromDayOffset: 2, toDayOffset: 2 },
    { fromHubName: "South Hub", toHubName: "North Hub", mode: "flight", fromDayOffset: 2, toDayOffset: 2 },
    { fromHubName: "North Hub", toHubName: "South Hub", mode: "bus", fromDayOffset: 2, toDayOffset: 2 },
  ],
});

describe("buildBookingItems", () => {
  it("builds hotel, transfer and activity items with relative dates and categories", () => {
    const items = buildBookingItems(plan, "2026-12-25");

    const hotel = items.find((item) => item.kind === "hotel");
    expect(hotel?.supplier_category).toBe("hotels");
    expect(hotel?.start_date).toBe("2026-12-25");
    expect(hotel?.details).toMatchObject({ checkin: "2026-12-25", checkout: "2026-12-27" });

    const transfers = items.filter((item) => item.kind === "transfer");
    expect(transfers.map((item) => item.supplier_category)).toEqual(["trains", "flights", "buses"]);
    expect(transfers[0].details).toMatchObject({
      from: "North Hub",
      to: "South Hub",
      date: "2026-12-27",
    });

    const activities = items.filter((item) => item.kind === "activity");
    expect(activities).toHaveLength(2);
    expect(activities.map((item) => item.start_date)).toEqual(["2026-12-25", "2026-12-27"]);
    expect(activities[0].plan_item_id).toBeUndefined();
    expect(activities.every((item) => item.supplier_category === "activities")).toBe(true);
  });

  it("does not create booking items for meals", () => {
    const items = buildBookingItems(plan, "2026-12-25");
    expect(items.some((item) => item.name === "Lunch")).toBe(false);
    expect(items.some((item) => item.kind === "activity" || item.kind === "hotel" || item.kind === "transfer")).toBe(true);
  });
});
