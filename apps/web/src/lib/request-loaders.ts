/*
 * Loads My Requests extras for one or more owned requests through the user's
 * RLS session: booking_events timelines, request items and signed voucher URLs
 * (via the owner storage read policy).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type RequestEvent = {
  id: string;
  request_id: string;
  status: string;
  note: string | null;
  created_at: string;
};

export type RequestItem = {
  id: string;
  request_id: string;
  kind: string;
  name: string;
  hub_name: string | null;
  city: string | null;
  start_date: string | null;
  status: string;
  confirmation_number: string | null;
  actual_price: number | string | null;
  currency: string;
};

export type RequestVoucher = {
  id: string;
  name: string;
  path: string;
  url: string | null;
};

export async function loadRequestExtras(supabase: SupabaseClient, requestIds: string[]) {
  const eventsByRequest = new Map<string, RequestEvent[]>();
  const itemsByRequest = new Map<string, RequestItem[]>();
  const vouchersByRequest = new Map<string, RequestVoucher[]>();
  if (requestIds.length === 0) return { eventsByRequest, itemsByRequest, vouchersByRequest };

  const [eventsResult, itemsResult] = await Promise.all([
    supabase
      .from("booking_events")
      .select("id, request_id, status, note, created_at")
      .in("request_id", requestIds)
      .order("created_at"),
    supabase
      .from("booking_request_items")
      .select(
        "id, request_id, kind, name, hub_name, city, start_date, status, confirmation_number, actual_price, currency",
      )
      .in("request_id", requestIds)
      .order("created_at"),
  ]);

  for (const event of (eventsResult.data ?? []) as RequestEvent[]) {
    const list = eventsByRequest.get(event.request_id) ?? [];
    list.push(event);
    eventsByRequest.set(event.request_id, list);
  }

  const items = (itemsResult.data ?? []) as RequestItem[];
  for (const item of items) {
    const list = itemsByRequest.get(item.request_id) ?? [];
    list.push(item);
    itemsByRequest.set(item.request_id, list);
  }

  const itemIds = items.map((item) => item.id);
  if (itemIds.length > 0) {
    const { data: voucherRows } = await supabase
      .from("vouchers")
      .select("id, request_item_id, storage_path")
      .in("request_item_id", itemIds);
    const itemById = new Map(items.map((item) => [item.id, item]));
    for (const voucher of (voucherRows ?? []) as Array<{
      id: string;
      request_item_id: string;
      storage_path: string;
    }>) {
      const item = itemById.get(voucher.request_item_id);
      if (!item) continue;
      let url: string | null = null;
      try {
        const { data } = await supabase.storage
          .from("vouchers")
          .createSignedUrl(voucher.storage_path, 3600);
        url = data?.signedUrl ?? null;
      } catch {
        url = null;
      }
      const list = vouchersByRequest.get(item.request_id) ?? [];
      list.push({ id: voucher.id, name: item.name, path: voucher.storage_path, url });
      vouchersByRequest.set(item.request_id, list);
    }
  }

  return { eventsByRequest, itemsByRequest, vouchersByRequest };
}
