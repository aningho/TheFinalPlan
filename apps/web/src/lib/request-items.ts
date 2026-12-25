/*
 * Derives the manual booking checklist (booking_request_items seeds) from a
 * plan and a start date: hotels, inter-city transfers and activities. Meals are
 * part of the price estimate but are not booked separately by the broker.
 */
import { addDays, type TripPlan } from "@tripbroker/core";

export type BookingItemSeed = {
  plan_item_id?: string;
  kind: "hotel" | "transfer" | "activity";
  name: string;
  supplier_category: string | null;
  hub_name: string | null;
  city: string | null;
  start_date: string | null;
  details: Record<string, unknown>;
};

function transferCategory(mode: string): string {
  if (mode === "flight") return "flights";
  if (mode === "train") return "trains";
  return "buses";
}

export function buildBookingItems(plan: TripPlan, startDate: string): BookingItemSeed[] {
  const items: BookingItemSeed[] = [];

  for (const stay of plan.hotelsStay) {
    const checkin = addDays(startDate, stay.checkInOffset);
    const checkout = addDays(startDate, stay.checkOutOffset);
    items.push({
      kind: "hotel",
      name: "Hotel stay",
      supplier_category: "hotels",
      hub_name: stay.hubName ?? null,
      city: stay.hubName ?? null,
      start_date: checkin,
      details: { city: stay.hubName ?? null, checkin, checkout },
    });
  }

  for (const transfer of plan.transfers) {
    const date = addDays(startDate, transfer.fromDayOffset ?? 0);
    items.push({
      kind: "transfer",
      name: `Transfer ${transfer.fromHubName ?? "hub"} to ${transfer.toHubName ?? "hub"}`,
      supplier_category: transferCategory(transfer.mode),
      hub_name: transfer.fromHubName ?? null,
      city: transfer.fromHubName ?? null,
      start_date: date,
      details: {
        from: transfer.fromHubName ?? null,
        to: transfer.toHubName ?? null,
        date,
        mode: transfer.mode,
      },
    });
  }

  for (const day of plan.days) {
    const date = addDays(startDate, day.dateOffset);
    for (const item of day.items) {
      if (item.kind !== "activity") continue;
      items.push({
        plan_item_id: item.id,
        kind: "activity",
        name: item.name,
        supplier_category: "activities",
        hub_name: item.hubName ?? day.hubName ?? null,
        city: item.hubName ?? day.hubName ?? null,
        start_date: date,
        details: { city: item.hubName ?? day.hubName ?? null, date },
      });
    }
  }

  return items;
}
