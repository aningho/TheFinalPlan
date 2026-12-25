/*
 * Pricing engine tests: rounding, fee modes, buffer, zero-traveller rejection,
 * missing-price estimates, FX conversion and determinism.
 */
import { describe, expect, it } from "vitest";
import {
  attachQuoteValidity,
  PricingError,
  priceItinerary,
  type FxRateInput,
} from "../src/pricing/price-itinerary";
import { tripPlanSchema, type TripPlan, type Travellers } from "../src/schemas/plan";
import type { SettingsMap } from "../src/schemas/booking";
import { isLiveTagged } from "../src/schemas/tags";

const settings: SettingsMap = {
  safety_buffer_pct: 10,
  service_fee_inr: 3000,
  fee_mode: "per_person",
  quote_validity_hours: 48,
  room_capacity: 2,
  hotel_nightly_estimate: { normal: 2500, luxury: 12000 },
  meal_cost_estimate: {
    normal: { breakfast: 200, lunch: 400, dinner: 600 },
    luxury: { breakfast: 600, lunch: 1200, dinner: 2000 },
  },
  local_transport_per_day: { normal: 400, luxury: 1500 },
  intercity_transfer_cost_per_km: { car: 12, bus: 2.5, train: 3.5, flight: 8 },
  activity_default_ticket_estimate: { normal: 500, luxury: 1800 },
};

const twoTravellers: Travellers = { count: 2, details: [] };
const oneTraveller: Travellers = { count: 1, details: [] };

function makePlan(overrides: Partial<TripPlan> = {}): TripPlan {
  return tripPlanSchema.parse({
    id: "plan-1",
    destinationId: "dest-1",
    durationDays: 4,
    mode: "normal",
    status: "draft",
    version: 1,
    days: [
      {
        dayNumber: 1,
        dateOffset: 0,
        items: [
          { dayNumber: 1, position: 0, kind: "activity", name: "Activity", placeId: "p1" },
          { dayNumber: 1, position: 1, kind: "meal", name: "Lunch", mealType: "lunch" },
        ],
      },
    ],
    hotelsStay: [{ checkInOffset: 0, checkOutOffset: 3 }],
    transfers: [{ mode: "train", distanceKm: 100 }],
    ...overrides,
  });
}

describe("priceItinerary", () => {
  it("adds all categories, the 10% buffer and the per-person service fee", () => {
    const result = priceItinerary(makePlan(), "2026-12-25", twoTravellers, settings, null);

    const byCategory = Object.fromEntries(result.lines.map((line) => [line.category, line.amount]));
    expect(byCategory.hotels.value).toBe(7500);
    expect(byCategory.intercity_transport.value).toBe(700);
    expect(byCategory.activities.value).toBe(1000);
    expect(byCategory.food.value).toBe(800);
    expect(byCategory.local_transport.value).toBe(3200);

    expect(result.subtotal.value).toBe(13200);
    expect(result.buffer.value).toBe(1320);
    expect(result.fee.value).toBe(6000);
    expect(result.total.value).toBe(20520);
    expect(result.currency).toBe("INR");
  });

  it("applies the fee per booking when fee_mode is per_booking", () => {
    const result = priceItinerary(
      makePlan(),
      "2026-12-25",
      twoTravellers,
      { ...settings, fee_mode: "per_booking" },
      null,
    );
    expect(result.fee.value).toBe(3000);
    expect(result.total.value).toBe(13200 + 1320 + 3000);
  });

  it("does not round until the end", () => {
    const plan = makePlan({
      durationDays: 1,
      days: [{ dayNumber: 1, dateOffset: 0, items: [{ dayNumber: 1, position: 0, kind: "activity", name: "Activity" }] }],
      hotelsStay: [{ checkInOffset: 0, checkOutOffset: 1 }],
      transfers: [{ mode: "train", distanceKm: 0.33 }],
    });
    const result = priceItinerary(plan, "2026-12-25", oneTraveller, settings, null);
    // 2500 hotel + 1.155 transfer + 500 activity + 400 local = 3401.155 exact
    expect(result.subtotal.value).toBe(3401);
    expect(result.lines.find((l) => l.category === "intercity_transport")?.amount.value).toBe(1);
    expect(result.buffer.value).toBe(340);
    expect(result.fee.value).toBe(3000);
    expect(result.total.value).toBe(Math.round(3401.155 * 1.1 + 3000));
  });

  it("rejects zero travellers", () => {
    expect(() =>
      priceItinerary(makePlan(), "2026-12-25", { count: 0, details: [] }, settings, null),
    ).toThrow(PricingError);
  });

  it("flags a missing item price as an estimate with a reason", () => {
    const result = priceItinerary(makePlan(), "2026-12-25", twoTravellers, settings, null);
    const activities = result.lines.find((line) => line.category === "activities");
    expect(activities?.amount.source).toBe("estimate");
    expect(activities?.amount.reason).toContain("activity_default_ticket_estimate");
    const food = result.lines.find((line) => line.category === "food");
    expect(food?.amount.source).toBe("estimate");
    expect(food?.amount.reason).toContain("meal_cost_estimate");
    expect(result.total.source).toBe("estimate");
  });

  it("converts a VND web price to INR and never labels web as live", () => {
    const plan = makePlan({
      hotelsStay: [
        {
          checkInOffset: 0,
          checkOutOffset: 1,
          nightlyPrice: {
            value: 250000,
            currency: "VND",
            source: "web",
            source_url: "https://example.com/hotel",
            needs_verification: true,
            fetched_at: "2026-12-01T00:00:00.000Z",
          },
        },
      ],
    });
    const fx: FxRateInput = { base: "VND", quote: "INR", rate: 0.0033 };
    const result = priceItinerary(plan, "2026-12-25", oneTraveller, settings, fx);
    const hotels = result.lines.find((line) => line.category === "hotels");
    expect(hotels?.amount.value).toBe(825);
    expect(hotels?.amount.source).toBe("web");
    expect(hotels?.amount.needs_verification).toBe(true);
    expect(isLiveTagged(hotels!.amount)).toBe(false);
    expect(() => priceItinerary(plan, "2026-12-25", oneTraveller, settings, null)).toThrow(
      /FX rate/,
    );
  });

  it("is deterministic for the same inputs", () => {
    const plan = makePlan();
    const first = priceItinerary(plan, "2026-12-25", twoTravellers, settings, null);
    const second = priceItinerary(plan, "2026-12-25", twoTravellers, settings, null);
    expect(first).toEqual(second);
  });

  it("attaches quote validity from settings only when asked", () => {
    const breakdown = priceItinerary(makePlan(), "2026-12-25", twoTravellers, settings, null);
    const withMeta = attachQuoteValidity(breakdown, settings, new Date("2026-12-25T10:00:00.000Z"));
    expect(withMeta.computed_at).toBe("2026-12-25T10:00:00.000Z");
    expect(Date.parse(withMeta.valid_until ?? "") - Date.parse("2026-12-25T10:00:00.000Z")).toBe(
      48 * 3_600_000,
    );
  });
});
