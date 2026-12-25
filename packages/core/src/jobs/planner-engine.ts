/*
 * Resumable planner engine. One job = one plan generation; each tick runs the
 * next step and persists state so Vercel's time limit is respected. Every step
 * is idempotent: if its output already exists in state it is skipped without
 * vendor calls. Money, distances and dates are computed by code, never the LLM;
 * Google Places display fields stay in the cache and are never sent to the LLM.
 */
import {
  priceItinerary,
  PricingError,
  type FxRateInput,
} from "../pricing/price-itinerary";
import { z } from "zod";
import { addMealSlots } from "../planner/add-meal-slots";
import { allocateNights } from "../planner/allocate-nights";
import { clusterPlaces, placeScore, sortPlacesForVisit } from "../planner/cluster";
import { fillDays } from "../planner/fill-days";
import { haversineKm, medianPoint } from "../planner/geo";
import { isActivityPlace, isFoodPlace, isLodgingPlace } from "../planner/place-kinds";
import {
  buildTravelMatrix,
  orderHubs,
  type TravelMatrix,
} from "../planner/matrix";
import { pickHubs } from "../planner/pick-hubs";
import { chooseTransferMode } from "../planner/transfer-mode";
import type { Cluster, PlannerHub, PlannerPlace } from "../planner/types";
import type { LlmGateway } from "../providers/llm";
import type { PlaceRecord, PlacesProvider } from "../providers/places";
import type { RoutesProvider } from "../providers/routes";
import type { WebSearchProvider } from "../providers/web-search";
import type { SettingsMap } from "../schemas/booking";
import {
  planContentSchema,
  type HotelStay,
  type PlanContent,
  type PlanDay,
  type PlanMode,
  type PriceBreakdown,
  type Transfer,
  type TripPlan,
} from "../schemas/plan";
import { tagEstimate } from "../schemas/tags";
import {
  readDurationSetting,
  readModeNumberSetting,
  readNumberMapSetting,
  readNumberSetting,
  readStringArraySetting,
  readStringMapSetting,
  readStringSetting,
  readTransferThresholds,
} from "../settings/read";
import { hhmmToMinutes } from "../utils/time";
import { lookupWebPrice } from "./web-price";

export const PLANNER_STEPS = [
  "fetch_places",
  "cluster",
  "pick_hubs",
  "order_hubs",
  "allocate_nights",
  "fill_days",
  "add_meals",
  "pick_hotels",
  "transfers",
  "polish",
  "finalize",
] as const;

export type PlannerStep = (typeof PLANNER_STEPS)[number];

export type PlannerState = {
  completed: PlannerStep[];
  candidatePlaceIds?: string[];
  clusters?: Array<{ id: string; memberIds: string[] }>;
  hubs?: Array<{ id: string; name: string; centrePlaceId: string | null; placeIds: string[] }>;
  orderedHubIds?: string[];
  routeMatrix?: TravelMatrix;
  hubNights?: Array<{ hubId: string; nights: number }>;
  days?: PlanDay[];
  hotelsStay?: HotelStay[];
  transfers?: Transfer[];
  dayTexts?: Array<{ dayNumber: number; title: string; summary: string }>;
  priceTemplate?: PriceBreakdown;
  draft?: PlanContent;
};

export function emptyPlannerState(): PlannerState {
  return { completed: [] };
}

/** Repairs loose JSONB loaded from plan_jobs.state into a PlannerState. */
export function parsePlannerState(raw: unknown): PlannerState {
  if (!raw || typeof raw !== "object") return emptyPlannerState();
  const value = raw as Partial<PlannerState>;
  const completed = Array.isArray(value.completed)
    ? value.completed.filter((step): step is PlannerStep => PLANNER_STEPS.includes(step as PlannerStep))
    : [];
  return { ...value, completed: [...new Set(completed)] };
}

export type PlannerDestination = {
  id: string;
  name: string;
  countryCode: string;
  currency: string;
  defaultHubsHint: string[];
};

export type PlannerPlanTarget = {
  planId: string;
  destinationId: string;
  durationDays: number;
  mode: PlanMode;
  version: number;
};

export type PlannerPlacesStore = {
  load(ids: string[]): Promise<PlaceRecord[]>;
  save(records: PlaceRecord[]): Promise<void>;
};

export type PlannerContext = {
  settings: SettingsMap;
  destination: PlannerDestination;
  target: PlannerPlanTarget;
  placesProvider: PlacesProvider;
  placesStore: PlannerPlacesStore;
  routesProvider: RoutesProvider | null;
  webSearchProvider: WebSearchProvider | null;
  llm: LlmGateway;
  fxRate?: FxRateInput | null;
  now?: () => Date;
};

export type PlannerStepResult = {
  state: PlannerState;
  step: PlannerStep | null;
  done: boolean;
  progress: number;
};

function toPlannerPlace(record: PlaceRecord): PlannerPlace | null {
  if (
    record.lat === null ||
    record.lng === null ||
    !Number.isFinite(record.lat) ||
    !Number.isFinite(record.lng)
  ) {
    return null;
  }
  return {
    id: record.placeId,
    lat: record.lat,
    lng: record.lng,
    rating: record.rating,
    userRatingCount: record.userRatingCount,
    types: record.types,
    primaryType: record.primaryType,
    openMinutes: record.openMinutes,
    closeMinutes: record.closeMinutes,
  };
}

async function loadPlaces(ctx: PlannerContext, ids: string[]): Promise<Map<string, PlannerPlace>> {
  const records = ids.length > 0 ? await ctx.placesStore.load(ids) : [];
  const map = new Map<string, PlannerPlace>();
  for (const record of records) {
    const place = toPlannerPlace(record);
    if (place) map.set(place.id, place);
  }
  return map;
}

function hubNightsMap(state: PlannerState): Record<string, number> {
  const map: Record<string, number> = {};
  for (const entry of state.hubNights ?? []) map[entry.hubId] = entry.nights;
  return map;
}

function hubCentre(hub: { placeIds: string[]; centrePlaceId: string | null }, places: Map<string, PlannerPlace>) {
  const centrePlace = hub.centrePlaceId ? places.get(hub.centrePlaceId) : undefined;
  if (centrePlace) return { lat: centrePlace.lat, lng: centrePlace.lng };
  const members = hub.placeIds
    .map((id) => places.get(id))
    .filter((place): place is PlannerPlace => Boolean(place));
  return medianPoint(members);
}

function orderedHubs(state: PlannerState): Array<{
  id: string;
  name: string;
  centrePlaceId: string | null;
  placeIds: string[];
}> {
  const hubs = state.hubs ?? [];
  const order = state.orderedHubIds ?? hubs.map((hub) => hub.id);
  const byId = new Map(hubs.map((hub) => [hub.id, hub]));
  return order.map((id) => byId.get(id)).filter((hub): hub is NonNullable<typeof hub> => Boolean(hub));
}

function progressFor(completed: number): number {
  return Math.round((completed / PLANNER_STEPS.length) * 100);
}

function nextStepFor(state: PlannerState): PlannerStep | null {
  return PLANNER_STEPS.find((step) => !state.completed.includes(step)) ?? null;
}

type StepOutput = { patch: Partial<PlannerState>; skipped: boolean };

async function stepFetchPlaces(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (state.candidatePlaceIds) return { patch: {}, skipped: true };

  const templates = readStringArraySetting(ctx.settings, "place_query_templates");
  const maxRequests = Math.max(
    1,
    Math.floor(readNumberSetting(ctx.settings, "places_max_requests_per_job")),
  );
  const queries = templates
    .map((template) => template.replaceAll("{destination}", ctx.destination.name))
    .filter((query) => query.trim().length > 0)
    .slice(0, maxRequests);

  const settled = await Promise.allSettled(
    queries.map((query) => ctx.placesProvider.searchText({ query, maxResults: 20 })),
  );
  const records: PlaceRecord[] = [];
  for (const outcome of settled) {
    if (outcome.status === "fulfilled") records.push(...outcome.value);
  }
  if (records.length === 0) {
    throw new Error("No candidate places found. Check the Places provider configuration.");
  }

  const deduped = new Map<string, PlaceRecord>();
  for (const record of records) {
    if (toPlannerPlace(record) && !deduped.has(record.placeId)) deduped.set(record.placeId, record);
  }
  if (deduped.size === 0) {
    throw new Error("Places returned no records with coordinates.");
  }

  await ctx.placesStore.save([...deduped.values()]);
  const ids = [...deduped.keys()].sort();
  return { patch: { candidatePlaceIds: ids }, skipped: false };
}

async function stepCluster(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (state.clusters) return { patch: {}, skipped: true };
  const ids = state.candidatePlaceIds ?? [];
  const places = await loadPlaces(ctx, ids);
  const radiusKm = readNumberSetting(ctx.settings, "cluster_radius_km");
  const minPlaces = Math.max(1, Math.floor(readNumberSetting(ctx.settings, "cluster_min_places")));
  const clusters = clusterPlaces([...places.values()], { radiusKm, minPlaces });
  if (clusters.length === 0) throw new Error("Could not cluster any places for this destination.");
  return {
    patch: { clusters: clusters.map((cluster) => ({ id: cluster.id, memberIds: cluster.memberIds })) },
    skipped: false,
  };
}

async function stepPickHubs(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (state.hubs) return { patch: {}, skipped: true };
  const places = await loadPlaces(ctx, state.candidatePlaceIds ?? []);
  const clusterList: Cluster[] = (state.clusters ?? []).map((stored) => {
    const members = stored.memberIds
      .map((id) => places.get(id))
      .filter((place): place is PlannerPlace => Boolean(place));
    return {
      id: stored.id,
      memberIds: stored.memberIds,
      centre: medianPoint(members) ?? { lat: 0, lng: 0 },
      weight: stored.memberIds.length,
    };
  });
  const count = Math.max(
    1,
    Math.floor(readDurationSetting(ctx.settings, "plan_hub_count", ctx.target.durationDays)),
  );
  const hubs: PlannerHub[] = pickHubs({
    clusters: clusterList,
    count,
    places,
    hintNames: ctx.destination.defaultHubsHint,
  });
  if (hubs.length === 0) throw new Error("No hubs could be picked for this plan.");
  return {
    patch: {
      hubs: hubs.map((hub) => ({
        id: hub.id,
        name: hub.name,
        centrePlaceId: hub.centrePlaceId,
        placeIds: hub.placeIds,
      })),
    },
    skipped: false,
  };
}

async function stepOrderHubs(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (state.orderedHubIds && state.routeMatrix) return { patch: {}, skipped: true };
  const hubs = state.hubs ?? [];
  if (hubs.length === 0) throw new Error("No hubs to order.");
  const allPlaceIds = [...new Set(hubs.flatMap((hub) => hub.placeIds))];
  const places = await loadPlaces(ctx, allPlaceIds);

  const coords = hubs.map((hub) => {
    const centre = hubCentre(hub, places);
    if (!centre) throw new Error(`Hub ${hub.id} has no coordinates.`);
    return { id: hub.id, lat: centre.lat, lng: centre.lng };
  });

  let result = null;
  if (ctx.routesProvider) {
    try {
      result = await ctx.routesProvider.matrix({ locations: coords });
    } catch {
      result = null;
    }
  }
  const matrix = buildTravelMatrix({
    ids: coords.map((coord) => coord.id),
    coordinates: coords.map((coord) => ({ lat: coord.lat, lng: coord.lng })),
    result,
  });
  const ordered = orderHubs(coords, matrix);
  return {
    patch: {
      orderedHubIds: ordered.order.map((hub) => hub.id),
      routeMatrix: ordered.matrix,
    },
    skipped: false,
  };
}

async function stepAllocateNights(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (state.hubNights) return { patch: {}, skipped: true };
  const hubs = orderedHubs(state);
  const totalNights = Math.max(0, ctx.target.durationDays - 1);
  const allocation = allocateNights(
    hubs.map((hub) => ({ id: hub.id, weight: hub.placeIds.length })),
    totalNights,
  );
  return { patch: { hubNights: allocation }, skipped: false };
}

async function stepFillDays(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (state.days) return { patch: {}, skipped: true };
  const places = await loadPlaces(ctx, state.candidatePlaceIds ?? []);
  const hubs = orderedHubs(state);
  const nights = hubNightsMap(state);

  const days = fillDays({
    durationDays: ctx.target.durationDays,
    hubs: hubs.map((hub) => ({
      id: hub.id,
      name: hub.name,
      activityPlaceIds: hub.placeIds.filter((id) => {
        const place = places.get(id);
        return Boolean(place && isActivityPlace(place));
      }),
    })),
    hubNights: nights,
    places,
    maxActivitiesPerDay: Math.max(
      0,
      Math.floor(readModeNumberSetting(ctx.settings, "max_activities_per_day", ctx.target.mode)),
    ),
    dayStartMinutes: hhmmToMinutes(readStringSetting(ctx.settings, "day_start_time")),
    dayEndMinutes: hhmmToMinutes(readStringSetting(ctx.settings, "day_end_time")),
    activityVisitMinutes: readNumberSetting(ctx.settings, "activity_visit_minutes"),
    activityTravelMinutes: readNumberSetting(ctx.settings, "activity_travel_buffer_minutes"),
  });
  return { patch: { days }, skipped: false };
}

async function stepAddMeals(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (!state.days) throw new Error("Days must be filled before adding meals.");
  if (state.days.some((day) => day.items.some((item) => item.kind === "meal"))) {
    return { patch: {}, skipped: true };
  }

  const places = await loadPlaces(ctx, state.candidatePlaceIds ?? []);
  const hubs = orderedHubs(state);
  const restaurantsByHub = new Map<string, PlannerPlace[]>();
  for (const hub of hubs) {
    restaurantsByHub.set(
      hub.id,
      sortPlacesForVisit(
        hub.placeIds
          .map((id) => places.get(id))
          .filter((place): place is PlannerPlace => Boolean(place && isFoodPlace(place))),
      ),
    );
  }
  const fallbackRestaurants = [...places.values()]
    .filter((place) => isFoodPlace(place))
    .sort((a, b) => placeScore(b) - placeScore(a) || a.id.localeCompare(b.id));
  const mealSlotTimes = readStringMapSetting(ctx.settings, "meal_slot_times");
  for (const meal of ["breakfast", "lunch", "dinner"]) {
    if (!mealSlotTimes[meal]) throw new Error(`Missing meal_slot_times setting for ${meal}`);
  }

  const days = addMealSlots({
    days: state.days,
    restaurantsByHub,
    mealSlotTimes,
    fallbackRestaurants,
  });
  return { patch: { days }, skipped: false };
}

async function stepPickHotels(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (state.hotelsStay) return { patch: {}, skipped: true };
  const places = await loadPlaces(ctx, state.candidatePlaceIds ?? []);
  const hubs = orderedHubs(state);
  const nights = hubNightsMap(state);

  const stays: HotelStay[] = [];
  let offset = 0;
  for (const hub of hubs) {
    const nightCount = Math.max(0, nights[hub.id] ?? 0);
    const hotels = hub.placeIds
      .map((id) => places.get(id))
      .filter((place): place is PlannerPlace => Boolean(place && isLodgingPlace(place)));
    const ranked = [...hotels].sort((a, b) => {
      if (ctx.target.mode === "luxury") {
        return (
          (b.rating ?? 0) - (a.rating ?? 0) ||
          placeScore(b) - placeScore(a) ||
          a.id.localeCompare(b.id)
        );
      }
      return placeScore(b) - placeScore(a) || a.id.localeCompare(b.id);
    });
    if (nightCount > 0 && ranked.length > 0) {
      stays.push({
        hubId: hub.id,
        hubName: hub.name,
        placeId: ranked[0].id,
        hotelName: null,
        checkInOffset: offset,
        checkOutOffset: offset + nightCount,
        nightlyPrice: null,
      });
    }
    offset += nightCount;
  }
  return { patch: { hotelsStay: stays }, skipped: false };
}

async function stepTransfers(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (state.transfers) return { patch: {}, skipped: true };
  const places = await loadPlaces(ctx, state.candidatePlaceIds ?? []);
  const hubs = orderedHubs(state);
  const nights = hubNightsMap(state);
  if (hubs.length <= 1) return { patch: { transfers: [] }, skipped: false };

  const thresholds = readTransferThresholds(ctx.settings);
  const perKm = readNumberMapSetting(ctx.settings, "intercity_transfer_cost_per_km");
  let offset = 0;
  const offsets: number[] = [];
  for (const hub of hubs) {
    offsets.push(offset);
    offset += Math.max(0, nights[hub.id] ?? 0);
  }

  const legs = [];
  for (let i = 0; i + 1 < hubs.length; i += 1) {
    const from = hubs[i];
    const to = hubs[i + 1];
    const fromCentre = hubCentre(from, places);
    const toCentre = hubCentre(to, places);
    if (!fromCentre || !toCentre) {
      throw new Error(`Hub ${from.id} or ${to.id} has no coordinates for a transfer.`);
    }
    const distanceKm = Math.round(haversineKm(fromCentre, toCentre) * 1.3 * 10) / 10;
    const mode = chooseTransferMode(distanceKm, thresholds);
    const fromIdx = state.routeMatrix?.ids.indexOf(from.id) ?? -1;
    const toIdx = state.routeMatrix?.ids.indexOf(to.id) ?? -1;
    const durationMinutes =
      fromIdx >= 0 && toIdx >= 0 ? (state.routeMatrix?.minutes[fromIdx][toIdx] ?? null) : null;
    legs.push({
      from,
      to,
      distanceKm,
      mode,
      durationMinutes,
      arrivalDayOffset: offsets[i + 1],
    });
  }

  const webPrices = await Promise.all(
    legs.slice(0, 2).map((leg) =>
      lookupWebPrice({
        search: ctx.webSearchProvider,
        llm: ctx.llm,
        query: `${ctx.destination.name} ${leg.mode} ticket price ${leg.from.name} to ${leg.to.name}`,
        now: ctx.now,
      }).catch(() => null),
    ),
  );

  const transfers: Transfer[] = legs.map((leg, index) => {
    const webPrice = index < 2 ? webPrices[index] : null;
    let price = webPrice;
    if (!price) {
      const rate = perKm[leg.mode];
      if (rate !== undefined && Number.isFinite(rate) && rate >= 0) {
        const perPerson = Math.round(leg.distanceKm * rate * 100) / 100;
        price = {
          ...tagEstimate(perPerson, `Estimated from intercity_transfer_cost_per_km setting for ${leg.mode}`),
          currency: "INR",
        };
      } else {
        price = null;
      }
    }
    return {
      fromHubId: leg.from.id,
      toHubId: leg.to.id,
      fromHubName: leg.from.name,
      toHubName: leg.to.name,
      mode: leg.mode,
      distanceKm: leg.distanceKm,
      durationMinutes: leg.durationMinutes,
      price,
      fromDayOffset: leg.arrivalDayOffset,
      toDayOffset: leg.arrivalDayOffset,
    };
  });

  return { patch: { transfers }, skipped: false };
}

async function stepPolish(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (state.dayTexts) return { patch: {}, skipped: true };
  const days = state.days ?? [];
  const fallback = days.map((day) => ({
    dayNumber: day.dayNumber,
    title: `Day ${day.dayNumber}: ${day.hubName ?? ctx.destination.name}`,
    summary: `Explore ${day.hubName ?? ctx.destination.name} at a relaxed pace.`,
  }));

  const dayTextsSchema = z.object({
    days: z.array(
      z.object({
        dayNumber: z.number().int().min(1),
        title: z.string().min(1).max(80),
        summary: z.string().min(1).max(300),
      }),
    ),
  });

  const result = await ctx.llm.generateStructured({
    schema: dayTextsSchema,
    systemPrompt:
      "You write short titles and one-sentence summaries for days of a ready-made trip. Use only the facts in the payload. Do not invent prices, opening times, weather or place names. One entry per day, dayNumber starting at 1.",
    payload: {
      destination: ctx.destination.name,
      durationDays: ctx.target.durationDays,
      mode: ctx.target.mode,
      days: days.map((day) => ({
        dayNumber: day.dayNumber,
        hubName: day.hubName,
        activities: day.items.filter((item) => item.kind === "activity").length,
        meals: day.items.filter((item) => item.kind === "meal").length,
      })),
    },
    maxOutputTokens: 1200,
    temperature: 0.6,
  });

  if (result.ok) {
    const expected = new Set(days.map((day) => day.dayNumber));
    const received = new Set(result.data.days.map((day) => day.dayNumber));
    const exact =
      result.data.days.length === days.length &&
      [...expected].every((dayNumber) => received.has(dayNumber)) &&
      [...received].every((dayNumber) => expected.has(dayNumber));
    if (exact) {
      return {
        patch: {
          dayTexts: [...result.data.days]
            .sort((a, b) => a.dayNumber - b.dayNumber)
            .map((day) => ({ dayNumber: day.dayNumber, title: day.title, summary: day.summary })),
        },
        skipped: false,
      };
    }
  }

  return { patch: { dayTexts: fallback }, skipped: false };
}

async function stepFinalize(ctx: PlannerContext, state: PlannerState): Promise<StepOutput> {
  if (state.draft && state.priceTemplate) return { patch: {}, skipped: true };
  const dayTexts = new Map((state.dayTexts ?? []).map((entry) => [entry.dayNumber, entry]));
  const days = (state.days ?? []).map((day) => ({
    ...day,
    title: dayTexts.get(day.dayNumber)?.title ?? day.title,
    summary: dayTexts.get(day.dayNumber)?.summary ?? day.summary,
  }));
  const hotelsStay = state.hotelsStay ?? [];
  const transfers = state.transfers ?? [];
  const title = `${ctx.destination.name} · ${ctx.target.durationDays} days · ${ctx.target.mode}`;

  const draft = planContentSchema.parse({ title, days, hotelsStay, transfers });
  const today = (ctx.now?.() ?? new Date()).toISOString().slice(0, 10);
  const planForPricing: TripPlan = {
    id: ctx.target.planId,
    destinationId: ctx.destination.id,
    destinationName: ctx.destination.name,
    countryCode: ctx.destination.countryCode,
    currency: ctx.destination.currency,
    durationDays: ctx.target.durationDays,
    mode: ctx.target.mode,
    status: "draft",
    version: ctx.target.version,
    title,
    days,
    hotelsStay,
    transfers,
    priceTemplate: null,
    generatedAt: null,
    publishedAt: null,
  };

  let priceTemplate: PriceBreakdown;
  try {
    priceTemplate = priceItinerary(
      planForPricing,
      today,
      { count: 1, details: [] },
      ctx.settings,
      ctx.fxRate ?? null,
    );
  } catch (error) {
    throw new PricingError(
      `Could not compute the price template: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  return { patch: { days, draft, priceTemplate }, skipped: false };
}

type StepHandler = (ctx: PlannerContext, state: PlannerState) => Promise<StepOutput>;

const HANDLERS: Record<PlannerStep, StepHandler> = {
  fetch_places: stepFetchPlaces,
  cluster: stepCluster,
  pick_hubs: stepPickHubs,
  order_hubs: stepOrderHubs,
  allocate_nights: stepAllocateNights,
  fill_days: stepFillDays,
  add_meals: stepAddMeals,
  pick_hotels: stepPickHotels,
  transfers: stepTransfers,
  polish: stepPolish,
  finalize: stepFinalize,
};

/**
 * Runs the next unfinished step. Steps whose outputs already exist in state are
 * marked complete without calling any provider, so retries are safe.
 */
export async function runPlannerStep(
  ctx: PlannerContext,
  rawState: PlannerState,
): Promise<PlannerStepResult> {
  let state = parsePlannerState(rawState);

  for (let guard = 0; guard <= PLANNER_STEPS.length + 1; guard += 1) {
    const step = nextStepFor(state);
    if (!step) {
      return { state, step: null, done: true, progress: 100 };
    }
    const output = await HANDLERS[step](ctx, state);
    state = {
      ...state,
      ...output.patch,
      completed: [...new Set([...state.completed, step])],
    };
    const done = nextStepFor(state) === null;
    if (!output.skipped || done) {
      return { state, step, done, progress: progressFor(state.completed.length) };
    }
  }

  return { state, step: null, done: true, progress: 100 };
}
