/*
 * Deterministic pricing engine. Every price line carries a source tag. Values
 * are computed from item prices (converted to INR with the supplied FX rate)
 * or editable settings estimates, buffered, fee-added, and rounded only once
 * at the very end. Same inputs always produce the same output.
 */
import type { SettingsMap } from "../schemas/booking";
import {
  priceBreakdownSchema,
  travellersSchema,
  type PlanMode,
  type PriceBreakdown,
  type PriceCategory,
  type PriceLine,
  type Travellers,
  type TripPlan,
} from "../schemas/plan";
import {
  combineTags,
  tagEstimate,
  type SourceTag,
  type Tagged,
  type TaggedMoney,
} from "../schemas/tags";
import {
  readModeMealSetting,
  readModeNumberSetting,
  readNumberMapSetting,
  readNumberSetting,
  readStringSetting,
} from "../settings/read";
import { parseISODate } from "../utils/dates";

export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PricingError";
  }
}

export type FxRateInput = { base: string; quote: string; rate: number };

function convertToInr(amount: number, currency: string, fxRate: FxRateInput | null | undefined): number {
  const cur = currency.toUpperCase();
  if (cur === "INR") return amount;
  if (!fxRate || !Number.isFinite(fxRate.rate) || fxRate.rate <= 0) {
    throw new PricingError(`Missing FX rate for ${cur} -> INR`);
  }
  const base = fxRate.base.toUpperCase();
  const quote = fxRate.quote.toUpperCase();
  if (base === cur && quote === "INR") return amount * fxRate.rate;
  if (base === "INR" && quote === cur) return amount / fxRate.rate;
  throw new PricingError(`FX rate does not cover ${cur} -> INR`);
}

type ConvertedPrice = { amount: number; source: SourceTag; meta: Omit<Tagged<unknown>, "value" | "source"> };

function convertTaggedMoney(
  price: TaggedMoney,
  fxRate: FxRateInput | null | undefined,
): ConvertedPrice {
  if (price.value < 0 || !Number.isFinite(price.value)) {
    throw new PricingError("Price value must be a non-negative number");
  }
  if (price.source === "web") {
    if (!price.source_url) throw new PricingError("Web-tagged price is missing source_url");
    if (price.needs_verification !== true) {
      throw new PricingError("Web-tagged price must be marked as needing verification");
    }
  }
  if (price.source === "estimate" && !price.reason) {
    throw new PricingError("Estimate-tagged price is missing a reason");
  }
  return {
    amount: convertToInr(price.value, price.currency, fxRate),
    source: price.source,
    meta: {
      fetched_at: price.fetched_at ?? null,
      source_url: price.source_url ?? null,
      needs_verification: price.source === "web" ? true : price.needs_verification,
      reason: price.reason ?? null,
    },
  };
}

type CategoryAccumulator = {
  exact: number;
  components: Tagged<unknown>[];
  count: number;
};

function emptyAccumulator(): CategoryAccumulator {
  return { exact: 0, components: [], count: 0 };
}

function addComponent(acc: CategoryAccumulator, exact: number, tag: Tagged<unknown>): void {
  acc.exact += exact;
  acc.components.push(tag);
  acc.count += 1;
}

function finaliseLine(
  category: PriceCategory,
  label: string,
  acc: CategoryAccumulator,
  emptyReason: string,
): { line: PriceLine; exact: number } {
  if (acc.components.length === 0) {
    const tag = tagEstimate(0, emptyReason);
    return {
      line: { category, label, detail: null, amount: { ...tag, value: 0 } },
      exact: 0,
    };
  }
  const tag = combineTags(acc.components, Math.round(acc.exact));
  return {
    line: { category, label, detail: `${acc.count} item(s)`, amount: tag },
    exact: acc.exact,
  };
}

/**
 * Computes the full price breakdown in INR for a plan and a date/traveller set.
 */
export function priceItinerary(
  plan: TripPlan,
  startDate: string,
  travellers: Travellers,
  settings: SettingsMap,
  fxRate: FxRateInput | null = null,
): PriceBreakdown {
  if (!travellers || !Number.isInteger(travellers.count) || travellers.count <= 0) {
    throw new PricingError("At least one traveller is required");
  }
  travellersSchema.parse(travellers);
  if (!startDate) throw new PricingError("Start date is required");
  parseISODate(startDate);

  const mode: PlanMode = plan.mode;

  const hotels = emptyAccumulator();
  const roomCapacity = readNumberSetting(settings, "room_capacity");
  if (!Number.isFinite(roomCapacity) || roomCapacity <= 0) {
    throw new PricingError("room_capacity setting must be greater than zero");
  }
  const rooms = Math.max(1, Math.ceil(travellers.count / roomCapacity));
  for (const stay of plan.hotelsStay) {
    const nights = stay.checkOutOffset - stay.checkInOffset;
    if (!Number.isInteger(nights) || nights <= 0) {
      throw new PricingError("Hotel stay must have at least one night");
    }
    if (stay.nightlyPrice) {
      const converted = convertTaggedMoney(stay.nightlyPrice, fxRate);
      const tag: Tagged<unknown> = { value: converted.amount, source: converted.source, ...converted.meta };
      addComponent(hotels, converted.amount * nights * rooms, tag);
    } else {
      const nightly = readModeNumberSetting(settings, "hotel_nightly_estimate", mode);
      const tag = tagEstimate(nightly, `Estimated from hotel_nightly_estimate setting for ${mode}`);
      addComponent(hotels, nightly * nights * rooms, tag);
    }
  }

  const intercity = emptyAccumulator();
  const perKmFlat = readNumberMapSetting(settings, "intercity_transfer_cost_per_km");
  for (const transfer of plan.transfers) {
    if (transfer.price) {
      const converted = convertTaggedMoney(transfer.price, fxRate);
      const tag: Tagged<unknown> = { value: converted.amount, source: converted.source, ...converted.meta };
      addComponent(intercity, converted.amount * travellers.count, tag);
    } else if (transfer.distanceKm !== null && transfer.distanceKm !== undefined) {
      const rate = perKmFlat[transfer.mode];
      if (rate === undefined || !Number.isFinite(rate) || rate < 0) {
        throw new PricingError(`Missing intercity_transfer_cost_per_km for mode ${transfer.mode}`);
      }
      const perPerson = transfer.distanceKm * rate;
      const tag = tagEstimate(
        perPerson,
        `Estimated from intercity_transfer_cost_per_km setting for ${transfer.mode}`,
      );
      addComponent(intercity, perPerson * travellers.count, tag);
    } else {
      const tag = tagEstimate(0, "Transfer has no price or distance; priced at zero");
      addComponent(intercity, 0, tag);
    }
  }

  const activities = emptyAccumulator();
  for (const day of plan.days) {
    for (const item of day.items) {
      if (item.kind !== "activity") continue;
      if (item.price) {
        const converted = convertTaggedMoney(item.price, fxRate);
        const tag: Tagged<unknown> = { value: converted.amount, source: converted.source, ...converted.meta };
        addComponent(activities, converted.amount * travellers.count, tag);
      } else {
        const ticket = readModeNumberSetting(settings, "activity_default_ticket_estimate", mode);
        const tag = tagEstimate(
          ticket,
          `Estimated from activity_default_ticket_estimate setting for ${mode}`,
        );
        addComponent(activities, ticket * travellers.count, tag);
      }
    }
  }

  const food = emptyAccumulator();
  for (const day of plan.days) {
    for (const item of day.items) {
      if (item.kind !== "meal") continue;
      if (item.price) {
        const converted = convertTaggedMoney(item.price, fxRate);
        const tag: Tagged<unknown> = { value: converted.amount, source: converted.source, ...converted.meta };
        addComponent(food, converted.amount * travellers.count, tag);
      } else {
        const mealType = item.mealType ?? "lunch";
        const cost = readModeMealSetting(settings, "meal_cost_estimate", mode, mealType);
        const reason = item.mealType
          ? `Estimated from meal_cost_estimate setting for ${mode} ${mealType}`
          : `Meal type missing; estimated from meal_cost_estimate setting (${mode} lunch)`;
        const tag = tagEstimate(cost, reason);
        addComponent(food, cost * travellers.count, tag);
      }
    }
  }

  const local = emptyAccumulator();
  const localPerDay = readModeNumberSetting(settings, "local_transport_per_day", mode);
  addComponent(
    local,
    localPerDay * travellers.count * plan.durationDays,
    tagEstimate(
      localPerDay,
      `Estimated from local_transport_per_day setting for ${plan.durationDays} days`,
    ),
  );

  const hotelLine = finaliseLine("hotels", "Hotels", hotels, "No hotel stay in this plan");
  const intercityLine = finaliseLine(
    "intercity_transport",
    "Inter-city transport",
    intercity,
    "No inter-city transfers in this plan",
  );
  const activityLine = finaliseLine(
    "activities",
    "Activities & tickets",
    activities,
    "No paid activities in this plan",
  );
  const foodLine = finaliseLine("food", "Food", food, "No meal items in this plan");
  const localLine = finaliseLine("local_transport", "Local transport", local, "Local transport");

  const categoryResults = [hotelLine, intercityLine, activityLine, foodLine, localLine];
  const subtotalExact = categoryResults.reduce((sum, entry) => sum + entry.exact, 0);
  const categoryTags = categoryResults.map((entry) => entry.line.amount);
  const subtotalTag = combineTags(categoryTags, Math.round(subtotalExact));

  const bufferPct = readNumberSetting(settings, "safety_buffer_pct");
  const bufferExact = (subtotalExact * bufferPct) / 100;
  const bufferTag = tagEstimate(bufferExact, `Safety buffer ${bufferPct}% of subtotal`);

  const feeMode = readStringSetting(settings, "fee_mode");
  if (feeMode !== "per_person" && feeMode !== "per_booking") {
    throw new PricingError("fee_mode setting must be per_person or per_booking");
  }
  const serviceFee = readNumberSetting(settings, "service_fee_inr");
  const feeExact = serviceFee * (feeMode === "per_person" ? travellers.count : 1);
  const feeTag = tagEstimate(feeExact, `Service fee (${feeMode}) from service_fee_inr setting`);

  const totalExact = subtotalExact + bufferExact + feeExact;
  const totalTag = combineTags(
    [subtotalTag, bufferTag, feeTag],
    Math.round(totalExact),
  );

  const breakdown: PriceBreakdown = {
    lines: categoryResults.map((entry) => ({
      ...entry.line,
      amount: { ...entry.line.amount, value: Math.round(entry.line.amount.value) },
    })),
    subtotal: { ...subtotalTag, value: Math.round(subtotalExact) },
    buffer: { ...bufferTag, value: Math.round(bufferExact), source: "estimate", reason: bufferTag.reason ?? `Safety buffer ${bufferPct}% of subtotal` },
    fee: { ...feeTag, value: Math.round(feeExact), source: "estimate", reason: feeTag.reason ?? "Service fee" },
    total: { ...totalTag, value: Math.round(totalExact) },
    currency: "INR",
  };
  return priceBreakdownSchema.parse(breakdown);
}

/** Adds quote timestamps to a breakdown (kept out of the pure engine so the same inputs stay identical). */
export function attachQuoteValidity(
  breakdown: PriceBreakdown,
  settings: SettingsMap,
  now: Date = new Date(),
): PriceBreakdown {
  const hours = readNumberSetting(settings, "quote_validity_hours");
  if (!Number.isFinite(hours) || hours <= 0) {
    throw new PricingError("quote_validity_hours setting must be greater than zero");
  }
  const computedAt = now.toISOString();
  const expires = new Date(now.getTime() + hours * 3_600_000).toISOString();
  return {
    ...breakdown,
    computed_at: computedAt,
    valid_until: expires,
  };
}
