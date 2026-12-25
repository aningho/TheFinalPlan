/*
 * Planner engine tests with fake providers: the full 11-step run, step
 * idempotency (no duplicate vendor calls), LLM template fallback, web price
 * extraction, and the rule that Google display names never reach the LLM or
 * the stored draft.
 */
import { describe, expect, it } from "vitest";
import {
  emptyPlannerState,
  parsePlannerState,
  PLANNER_STEPS,
  runPlannerStep,
  type PlannerContext,
  type PlannerPlacesStore,
  type PlannerState,
} from "../src/jobs/planner-engine";
import { FakePlacesProvider } from "../src/providers/fake-places";
import { FakeRoutesProvider } from "../src/providers/fake-routes";
import {
  createLlmGateway,
  FakeLlmProvider,
  type LlmJsonRequest,
  type LlmRawResult,
} from "../src/providers/llm";
import type { PlaceRecord } from "../src/providers/places";
import { FakeWebSearchProvider } from "../src/providers/tavily";
import type { WebSearchItem } from "../src/providers/web-search";
import type { SettingsMap } from "../src/schemas/booking";

function record(
  id: string,
  name: string,
  lat: number,
  lng: number,
  types: string[],
  rating = 4.5,
): PlaceRecord {
  return {
    placeId: id,
    name,
    address: null,
    rating,
    userRatingCount: 200,
    types,
    primaryType: types[0] ?? null,
    lat,
    lng,
    openingHours: null,
    openMinutes: 540,
    closeMinutes: 1200,
    businessStatus: "OPERATIONAL",
    photos: null,
  };
}

function makePlaces(): PlaceRecord[] {
  return [
    record("a1", "Museum Alpha", 10.0, 100.0, ["tourist_attraction"]),
    record("a2", "Temple Beta", 10.01, 100.01, ["tourist_attraction"]),
    record("a3", "Garden Gamma", 10.02, 100.02, ["tourist_attraction"]),
    record("rA", "Spice Kitchen", 10.015, 100.015, ["restaurant"]),
    record("hA", "Harbor Hotel", 10.005, 100.005, ["lodging", "hotel"]),
    record("b1", "Falls Delta", 12.0, 102.0, ["tourist_attraction"]),
    record("b2", "Cave Epsilon", 12.01, 102.01, ["tourist_attraction"]),
    record("b3", "Lake Zeta", 12.02, 102.02, ["tourist_attraction"]),
    record("rB", "River Cafe", 12.015, 102.015, ["restaurant"]),
    record("hB", "Valley Lodge", 12.005, 102.005, ["lodging", "hotel"]),
  ];
}

const settings: SettingsMap = {
  place_query_templates: ["attraction {destination}", "restaurant {destination}", "lodging {destination}"],
  places_max_requests_per_job: 3,
  cluster_radius_km: 30,
  cluster_min_places: 2,
  plan_hub_count: { "4": 2 },
  max_activities_per_day: { normal: 2, luxury: 3 },
  day_start_time: "09:00",
  day_end_time: "21:00",
  meal_slot_times: { breakfast: "08:00", lunch: "12:30", dinner: "19:00" },
  activity_visit_minutes: 90,
  activity_travel_buffer_minutes: 15,
  transfer_mode_thresholds: [
    { mode: "car", max_km: 80 },
    { mode: "bus", max_km: 250 },
    { mode: "train", max_km: 600 },
    { mode: "flight", max_km: 20000 },
  ],
  intercity_transfer_cost_per_km: { car: 12, bus: 2.5, train: 3.5, flight: 8 },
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
  activity_default_ticket_estimate: { normal: 500, luxury: 1800 },
};

class MemoryPlacesStore implements PlannerPlacesStore {
  records = new Map<string, PlaceRecord>();

  async load(ids: string[]): Promise<PlaceRecord[]> {
    return ids
      .map((id) => this.records.get(id))
      .filter((item): item is PlaceRecord => Boolean(item));
  }

  async save(records: PlaceRecord[]): Promise<void> {
    for (const record of records) this.records.set(record.placeId, record);
  }
}

function polishHandler(request: LlmJsonRequest): LlmRawResult | string {
  const payload = request.payload as {
    days?: Array<{ dayNumber: number; hubName?: string | null }>;
    snippets?: unknown;
  };
  if (payload.days) {
    return JSON.stringify({
      days: payload.days.map((day) => ({
        dayNumber: day.dayNumber,
        title: `Planned day ${day.dayNumber}`,
        summary: `A relaxed day around ${day.hubName ?? "the destination"}.`,
      })),
    });
  }
  return { ok: false, error: "unexpected_request" };
}

function makeContext(options: {
  llm?: FakeLlmProvider;
  webResults?: WebSearchItem[];
  fxRate?: PlannerContext["fxRate"];
} = {}) {
  const places = new FakePlacesProvider(makePlaces());
  const store = new MemoryPlacesStore();
  const routes = new FakeRoutesProvider({
    durationsSeconds: [
      [0, 3600],
      [3600, 0],
    ],
  });
  const search = new FakeWebSearchProvider(options.webResults ?? []);
  const llm = options.llm ?? new FakeLlmProvider({ handler: polishHandler });
  const ctx: PlannerContext = {
    settings,
    destination: {
      id: "dest-test",
      name: "Testland",
      countryCode: "TL",
      currency: "TLD",
      defaultHubsHint: ["North Hub", "South Hub"],
    },
    target: {
      planId: "plan-test",
      destinationId: "dest-test",
      durationDays: 4,
      mode: "normal",
      version: 1,
    },
    placesProvider: places,
    placesStore: store,
    routesProvider: routes,
    webSearchProvider: search,
    llm: createLlmGateway({ providers: [llm] }),
    fxRate: options.fxRate ?? null,
    now: () => new Date("2026-12-25T10:00:00.000Z"),
  };
  return { ctx, places, store, routes, search, llm };
}

async function runToDone(ctx: PlannerContext, initial: PlannerState = emptyPlannerState()) {
  let state = parsePlannerState(initial);
  for (let i = 0; i < 15; i += 1) {
    const result = await runPlannerStep(ctx, state);
    state = result.state;
    if (result.done) return state;
  }
  throw new Error("planner did not finish in 15 ticks");
}

describe("planner engine", () => {
  it("generates a complete draft plan through all 11 steps", async () => {
    const { ctx, places, routes } = makeContext();
    const state = await runToDone(ctx);

    expect(state.completed).toEqual([...PLANNER_STEPS]);
    expect(state.days).toHaveLength(4);
    expect(state.days?.every((day) => day.items.filter((item) => item.kind === "meal").length === 3)).toBe(true);
    expect(state.days?.[0].title).toBe("Planned day 1");
    expect(state.hotelsStay).toHaveLength(2);
    expect(state.hotelsStay?.[0]).toMatchObject({ checkInOffset: 0, checkOutOffset: 2 });
    expect(state.hotelsStay?.[1]).toMatchObject({ checkInOffset: 2, checkOutOffset: 3 });
    expect(state.transfers).toHaveLength(1);
    expect(state.transfers?.[0].mode).toBe("train");
    expect(state.transfers?.[0].price?.source).toBe("estimate");
    expect(state.transfers?.[0].price?.reason).toContain("intercity_transfer_cost_per_km");
    expect(state.priceTemplate?.lines).toHaveLength(5);
    expect(state.priceTemplate?.total.value).toBeGreaterThan(0);
    expect(state.priceTemplate?.total.source).toBe("estimate");

    expect(places.searchCalls).toHaveLength(3);
    expect(routes.calls).toBe(1);

    // Only our own labels and DB-derived hub names are stored, never Google display names.
    const draftJson = JSON.stringify(state.draft);
    expect(draftJson).not.toMatch(/Museum Alpha|Spice Kitchen|Harbor Hotel|Falls Delta/);
    expect(state.draft?.days.length).toBe(4);
  });

  it("keeps steps idempotent: existing outputs skip vendor calls", async () => {
    const { ctx, places, llm } = makeContext();

    const first = await runPlannerStep(ctx, emptyPlannerState());
    expect(first.step).toBe("fetch_places");
    expect(places.searchCalls).toHaveLength(3);
    expect(first.state.candidatePlaceIds).toHaveLength(10);

    const second = await runPlannerStep(ctx, first.state);
    expect(second.step).toBe("cluster");
    expect(places.searchCalls).toHaveLength(3);

    // Simulate a crash that persisted the output but not the completed marker:
    // the step must be skipped without calling Places again.
    const partial: PlannerState = { ...first.state, completed: [] };
    const resumed = await runPlannerStep(ctx, partial);
    expect(resumed.step).toBe("cluster");
    expect(places.searchCalls).toHaveLength(3);

    const done = await runToDone(ctx, first.state);
    expect(done.completed).toEqual([...PLANNER_STEPS]);
    const llmCallsAtDone = llm.calls.length;

    const final = await runPlannerStep(ctx, done);
    expect(final.done).toBe(true);
    expect(final.step).toBeNull();
    expect(final.progress).toBe(100);
    expect(llm.calls.length).toBe(llmCallsAtDone);
    expect(places.searchCalls).toHaveLength(3);
  });

  it("falls back to template day text when the LLM is unavailable", async () => {
    const llm = new FakeLlmProvider({ responses: [] });
    const { ctx } = makeContext({ llm });
    const state = await runToDone(ctx);

    expect(state.dayTexts?.[0]).toEqual({
      dayNumber: 1,
      title: "Day 1: North Hub",
      summary: "Explore North Hub at a relaxed pace.",
    });
    expect(state.draft?.days[0].title).toBe("Day 1: North Hub");
    expect(llm.calls.length).toBeGreaterThanOrEqual(1);
  });

  it("tags an extracted web transfer price as web and never as live", async () => {
    const item: WebSearchItem = {
      title: "Train ticket",
      url: "https://example.com/train-tickets",
      content: "A sleeper seat costs about 120000 VND.",
    };
    const llm = new FakeLlmProvider({
      handler: (request) => {
        const payload = request.payload as { snippets?: unknown };
        if (payload.snippets) {
          return JSON.stringify({
            amount: 120000,
            currency: "VND",
            source_url: item.url,
          });
        }
        return polishHandler(request);
      },
    });
    const { ctx } = makeContext({
      llm,
      webResults: [item],
      fxRate: { base: "VND", quote: "INR", rate: 0.0033 },
    });
    const state = await runToDone(ctx);

    const transferPrice = state.transfers?.[0].price;
    expect(transferPrice?.source).toBe("web");
    expect(transferPrice?.source_url).toBe(item.url);
    expect(transferPrice?.needs_verification).toBe(true);
    expect(transferPrice?.value).toBe(120000);
    expect(transferPrice?.currency).toBe("VND");
    expect(state.priceTemplate?.total.value).toBeGreaterThan(0);

    // No Google Places display names are ever placed in LLM payloads.
    const payloads = JSON.stringify(llm.calls.map((call) => call.payload));
    expect(payloads).not.toMatch(/Museum Alpha|Spice Kitchen|Harbor Hotel/);
  });
});
