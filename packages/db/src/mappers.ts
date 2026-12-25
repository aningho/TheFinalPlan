/*
 * Maps database rows (snake_case) to the domain objects used everywhere else
 * (camelCase, source-tagged). Unknown or untagged prices are always treated as
 * estimates, never as live values.
 */
import {
  planContentSchema,
  priceBreakdownSchema,
  tripPlanSchema,
  type HotelStay,
  type PlanCard,
  type PlanContent,
  type PlanDay,
  type PlanItem,
  type PriceBreakdown,
  type SourceTag,
  type TaggedMoney,
  type Transfer,
  type TripPlan,
} from "@tripbroker/core";
import type {
  DestinationEmbed,
  HotelStayRow,
  HubRow,
  PlanDayRow,
  PlanItemRow,
  PlanRow,
  TransferRow,
} from "./types";

type TagSourceColumns = {
  price?: number | string | null;
  nightly_price?: number | string | null;
  price_currency?: string | null;
  source?: SourceTag | null;
  fetched_at?: string | null;
  source_url?: string | null;
  needs_verification?: boolean | null;
  reason?: string | null;
};

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Builds a tagged money value from stored columns; untagged rows become estimates. */
export function taggedMoneyFromColumns(
  columns: TagSourceColumns,
  amount: number | null,
  defaultCurrency: string,
): TaggedMoney | null {
  if (amount === null) return null;
  const currency = (columns.price_currency || defaultCurrency || "INR").toUpperCase();
  const source: SourceTag = columns.source ?? "estimate";
  const base: TaggedMoney = {
    value: amount,
    currency,
    source,
    fetched_at: columns.fetched_at ?? null,
    source_url: columns.source_url ?? null,
    needs_verification: columns.needs_verification ?? undefined,
    reason: columns.reason ?? null,
  };
  if (source === "web") {
    base.needs_verification = true;
    if (!base.reason) base.reason = null;
  }
  if (source === "estimate" && !base.reason) {
    base.reason = "Stored without an estimate reason";
  }
  return base;
}

export function pickDestination(row: PlanRow): DestinationEmbed | null {
  const embedded = row.destinations;
  if (!embedded) return null;
  if (Array.isArray(embedded)) return embedded[0] ?? null;
  return embedded;
}

export function planContentFromItinerary(itinerary: unknown): PlanContent | null {
  const parsed = planContentSchema.safeParse(itinerary);
  return parsed.success ? parsed.data : null;
}

export function priceBreakdownFromJson(value: unknown): PriceBreakdown | null {
  const parsed = priceBreakdownSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function timeOf(value: string | null): string | null {
  if (!value) return null;
  return value.slice(0, 5);
}

export function mapPlanItemRow(
  row: PlanItemRow,
  hubNames: Map<string, string>,
  defaultCurrency: string,
): PlanItem {
  const amount = toNumber(row.price);
  return {
    id: row.id,
    dayNumber: row.day_number,
    position: row.position,
    slot: row.slot,
    kind: row.kind,
    placeId: row.place_id,
    name: row.name,
    notes: row.notes,
    hubId: row.hub_id,
    hubName: row.hub_id ? (hubNames.get(row.hub_id) ?? null) : null,
    mealType: row.meal_type,
    startTime: timeOf(row.start_time),
    endTime: timeOf(row.end_time),
    price: taggedMoneyFromColumns(
      {
        price_currency: row.price_currency,
        source: row.source,
        fetched_at: row.fetched_at,
        source_url: row.source_url,
        needs_verification: row.needs_verification,
        reason: row.reason,
      },
      amount,
      defaultCurrency,
    ),
    priceRef: row.price_ref,
  };
}

export function mapHotelStayRow(
  row: HotelStayRow,
  hubNames: Map<string, string>,
  defaultCurrency: string,
): HotelStay {
  const amount = toNumber(row.nightly_price);
  return {
    id: row.id,
    hubId: row.hub_id,
    hubName: row.hub_id ? (hubNames.get(row.hub_id) ?? null) : null,
    placeId: row.place_id,
    hotelName: row.hotel_name,
    checkInOffset: row.check_in_offset,
    checkOutOffset: row.check_out_offset,
    nightlyPrice: taggedMoneyFromColumns(
      {
        price_currency: row.price_currency,
        source: row.source,
        fetched_at: row.fetched_at,
        source_url: row.source_url,
        needs_verification: row.needs_verification,
        reason: row.reason,
      },
      amount,
      defaultCurrency,
    ),
  };
}

export function mapTransferRow(
  row: TransferRow,
  hubNames: Map<string, string>,
  defaultCurrency: string,
): Transfer {
  const amount = toNumber(row.price);
  return {
    id: row.id,
    fromHubId: row.from_hub_id,
    toHubId: row.to_hub_id,
    fromHubName: row.from_hub_id ? (hubNames.get(row.from_hub_id) ?? null) : null,
    toHubName: row.to_hub_id ? (hubNames.get(row.to_hub_id) ?? null) : null,
    mode: row.mode,
    distanceKm: toNumber(row.distance_km),
    durationMinutes: row.duration_minutes,
    price: taggedMoneyFromColumns(
      {
        price_currency: row.price_currency,
        source: row.source,
        fetched_at: row.fetched_at,
        source_url: row.source_url,
        needs_verification: row.needs_verification,
        reason: row.reason,
      },
      amount,
      defaultCurrency,
    ),
    fromDayOffset: row.from_day_offset,
    toDayOffset: row.to_day_offset,
  };
}

export function planContentFromRows(input: {
  days: PlanDayRow[];
  items: PlanItemRow[];
  stays: HotelStayRow[];
  transfers: TransferRow[];
  hubs: HubRow[];
  defaultCurrency: string;
  fallbackItinerary?: unknown;
}): PlanContent {
  const hubNames = new Map(input.hubs.map((hub) => [hub.id, hub.name]));
  const fallback = planContentFromItinerary(input.fallbackItinerary);

  if (input.days.length === 0) {
    if (fallback) return fallback;
    return { days: [], hotelsStay: [], transfers: [] };
  }

  const days: PlanDay[] = [...input.days]
    .sort((a, b) => a.day_number - b.day_number)
    .map((day) => ({
      id: day.id,
      dayNumber: day.day_number,
      dateOffset: day.date_offset,
      hubId: day.hub_id,
      hubName: day.hub_id ? (hubNames.get(day.hub_id) ?? null) : null,
      title: day.title,
      summary: day.summary,
      items: input.items
        .filter((item) => item.day_number === day.day_number)
        .sort((a, b) => a.position - b.position)
        .map((item) => mapPlanItemRow(item, hubNames, input.defaultCurrency)),
    }));

  const hotelsStay = [...input.stays]
    .sort((a, b) => a.check_in_offset - b.check_in_offset)
    .map((stay) => mapHotelStayRow(stay, hubNames, input.defaultCurrency));

  const transfers = [...input.transfers]
    .sort((a, b) => (a.from_day_offset ?? 0) - (b.from_day_offset ?? 0))
    .map((transfer) => mapTransferRow(transfer, hubNames, input.defaultCurrency));

  return { days, hotelsStay, transfers };
}

export function mapPlanRow(
  row: PlanRow,
  input: {
    days: PlanDayRow[];
    items: PlanItemRow[];
    stays: HotelStayRow[];
    transfers: TransferRow[];
    hubs: HubRow[];
  },
): TripPlan {
  const destination = pickDestination(row);
  const currency = destination?.currency ?? "INR";
  const content = planContentFromRows({
    ...input,
    defaultCurrency: currency,
    fallbackItinerary: row.itinerary,
  });

  return tripPlanSchema.parse({
    id: row.id,
    destinationId: row.destination_id,
    destinationName: destination?.name ?? null,
    countryCode: destination?.country_code ?? null,
    currency,
    durationDays: row.duration_days,
    mode: row.mode,
    status: row.status,
    version: row.version,
    title: row.title ?? content.title ?? null,
    days: content.days,
    hotelsStay: content.hotelsStay,
    transfers: content.transfers,
    priceTemplate: priceBreakdownFromJson(row.price_template),
    generatedAt: row.generated_at,
    publishedAt: row.published_at,
  });
}

/** Builds a home-page card from a published plan row without extra queries. */
export function planCardFromRow(row: PlanRow): PlanCard {
  const destination = pickDestination(row);
  const content = planContentFromItinerary(row.itinerary);
  const price = priceBreakdownFromJson(row.price_template);

  const hubKeys = new Set<string>();
  for (const day of content?.days ?? []) {
    if (day.hubId) hubKeys.add(day.hubId);
    else if (day.hubName) hubKeys.add(`name:${day.hubName}`);
  }
  if (hubKeys.size === 0) {
    for (const stay of content?.hotelsStay ?? []) {
      if (stay.hubId) hubKeys.add(stay.hubId);
    }
  }

  return {
    id: row.id,
    destinationId: row.destination_id,
    destinationName: destination?.name ?? "",
    countryCode: destination?.country_code ?? "",
    durationDays: row.duration_days,
    mode: row.mode,
    version: row.version,
    status: row.status,
    title: row.title,
    hubCount: hubKeys.size,
    nights: Math.max(0, row.duration_days - 1),
    fromPriceInr: price ? price.total.value : null,
    quoteValidUntil: price?.valid_until ?? null,
  };
}
