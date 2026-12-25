/*
 * Query helpers shared by both apps. Callers pass the Supabase client they are
 * allowed to use (user session client for RLS-protected reads/writes, or the
 * service-role client only from admin/cron server code).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  PlanCard,
  SettingRecord,
  SettingsMap,
  SupplierTemplate,
  TripPlan,
} from "@tripbroker/core";
import {
  mapPlanRow,
  pickDestination,
  planCardFromRow,
} from "./mappers";
import type {
  BookingEventRow,
  BookingRequestItemRow,
  BookingRequestRow,
  EmailOutboxRow,
  HotelStayRow,
  HubRow,
  PlanDayRow,
  PlanItemRow,
  PlanJobRow,
  PlanRow,
  SupplierTemplateRow,
  TransferRow,
} from "./types";

const PLAN_SELECT = "*, destinations(name, country_code, currency)";

export async function getSettingsRows(client: SupabaseClient): Promise<SettingRecord[]> {
  const { data } = await client
    .from("settings")
    .select(
      "key, value, description, category, is_public, reviewed_at, reviewed_by, updated_at",
    )
    .order("key");
  return (data ?? []) as SettingRecord[];
}

/** Returns a key -> value map. publicOnly respects the RLS public read rule. */
export async function getSettingsMap(
  client: SupabaseClient,
  options: { publicOnly?: boolean } = {},
): Promise<SettingsMap> {
  const rows = await getSettingsRows(client);
  const map: SettingsMap = {};
  for (const row of rows) {
    if (options.publicOnly && !row.is_public) continue;
    map[row.key] = row.value;
  }
  return map;
}

export async function getSupplierTemplates(
  client: SupabaseClient,
): Promise<SupplierTemplate[]> {
  const { data } = await client
    .from("supplier_link_templates")
    .select("id, supplier, category, url_template, placeholders, verified_on, notes")
    .order("supplier")
    .order("category");
  return ((data ?? []) as SupplierTemplateRow[]).map((row) => ({
    id: row.id,
    supplier: row.supplier,
    category: row.category,
    url_template: row.url_template,
    placeholders: row.placeholders ?? [],
    verified_on: row.verified_on,
    notes: row.notes,
  }));
}

async function loadPlanChildren(client: SupabaseClient, plan: PlanRow) {
  const [daysResult, itemsResult, staysResult, transfersResult, hubsResult] =
    await Promise.all([
      client.from("plan_days").select("*").eq("plan_id", plan.id).order("day_number"),
      client
        .from("plan_items")
        .select("*")
        .eq("plan_id", plan.id)
        .order("day_number")
        .order("position"),
      client.from("hotels_stay").select("*").eq("plan_id", plan.id).order("check_in_offset"),
      client.from("transfers").select("*").eq("plan_id", plan.id).order("from_day_offset"),
      client.from("hubs").select("*").eq("destination_id", plan.destination_id),
    ]);

  return {
    days: (daysResult.data ?? []) as PlanDayRow[],
    items: (itemsResult.data ?? []) as PlanItemRow[],
    stays: (staysResult.data ?? []) as HotelStayRow[],
    transfers: (transfersResult.data ?? []) as TransferRow[],
    hubs: (hubsResult.data ?? []) as HubRow[],
  };
}

async function planById(
  client: SupabaseClient,
  id: string,
  onlyPublished: boolean,
): Promise<TripPlan | null> {
  let query = client.from("plans").select(PLAN_SELECT).eq("id", id);
  if (onlyPublished) query = query.eq("status", "published");
  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;
  const row = data as PlanRow;
  const children = await loadPlanChildren(client, row);
  return mapPlanRow(row, children);
}

export async function getPlanById(client: SupabaseClient, id: string): Promise<TripPlan | null> {
  return planById(client, id, false);
}

export async function getPublishedPlan(
  client: SupabaseClient,
  id: string,
): Promise<TripPlan | null> {
  return planById(client, id, true);
}

/** Published plans, newest version per destination/duration/mode. */
export async function getPublishedPlanCards(client: SupabaseClient): Promise<PlanCard[]> {
  const { data } = await client
    .from("plans")
    .select(PLAN_SELECT)
    .eq("status", "published")
    .order("duration_days")
    .order("mode");
  const rows = (data ?? []) as PlanRow[];
  const latest = new Map<string, PlanRow>();
  for (const row of rows) {
    const key = `${row.destination_id}:${row.duration_days}:${row.mode}`;
    const existing = latest.get(key);
    if (!existing || row.version > existing.version) latest.set(key, row);
  }
  return [...latest.values()].map(planCardFromRow);
}

export async function getDestinationByCode(
  client: SupabaseClient,
  countryCode: string,
) {
  const { data } = await client
    .from("destinations")
    .select("id, country_code, name, currency, default_hubs_hint, is_active")
    .eq("country_code", countryCode)
    .maybeSingle();
  return data ?? null;
}

export async function getDestinations(client: SupabaseClient) {
  const { data } = await client
    .from("destinations")
    .select("id, country_code, name, currency, default_hubs_hint, is_active")
    .order("name");
  return data ?? [];
}

export async function getProfile(client: SupabaseClient, userId: string) {
  const { data } = await client
    .from("profiles")
    .select("id, role, full_name, phone, saved_travellers, passport_number_enc")
    .eq("id", userId)
    .maybeSingle();
  return data ?? null;
}

export async function getFxRate(
  client: SupabaseClient,
  base: string,
  quote: string,
): Promise<{ base: string; quote: string; rate: number; fetched_at: string } | null> {
  const { data } = await client
    .from("fx_rates")
    .select("base, quote, rate, fetched_at")
    .eq("base", base)
    .eq("quote", quote)
    .maybeSingle();
  if (!data) return null;
  const row = data as { base: string; quote: string; rate: number | string; fetched_at: string };
  return { base: row.base, quote: row.quote, rate: Number(row.rate), fetched_at: row.fetched_at };
}

export async function upsertFxRate(
  client: SupabaseClient,
  rate: { base: string; quote: string; rate: number; fetched_at: string },
): Promise<void> {
  await client.from("fx_rates").upsert(
    {
      base: rate.base,
      quote: rate.quote,
      rate: rate.rate,
      fetched_at: rate.fetched_at,
    },
    { onConflict: "base,quote" },
  );
}

export async function getPlacesCacheEntry(
  client: SupabaseClient,
  placeId: string,
): Promise<{ placeId: string; fields: unknown; fetchedAt: string; expiresAt: string } | null> {
  const { data } = await client
    .from("places_cache")
    .select("place_id, fields, fetched_at, expires_at")
    .eq("place_id", placeId)
    .maybeSingle();
  if (!data) return null;
  const row = data as {
    place_id: string;
    fields: unknown;
    fetched_at: string;
    expires_at: string;
  };
  return {
    placeId: row.place_id,
    fields: row.fields,
    fetchedAt: row.fetched_at,
    expiresAt: row.expires_at,
  };
}

export async function upsertPlacesCacheEntry(
  client: SupabaseClient,
  entry: { placeId: string; fields: unknown; fetchedAt: string; expiresAt: string },
): Promise<void> {
  await client.from("places_cache").upsert({
    place_id: entry.placeId,
    fields: entry.fields,
    fetched_at: entry.fetchedAt,
    expires_at: entry.expiresAt,
  });
}

export async function recordUsage(
  client: SupabaseClient,
  entry: { provider: string; units: number; cost?: number | null; meta?: Record<string, unknown> },
): Promise<void> {
  await client.from("usage_log").insert({
    provider: entry.provider,
    units: entry.units,
    cost_estimate: entry.cost ?? null,
    meta: entry.meta ?? null,
  });
}

export async function recordAudit(
  client: SupabaseClient,
  entry: {
    actor: string | null;
    action: string;
    entity: string;
    entityId?: string | null;
    diff?: Record<string, unknown> | null;
  },
): Promise<void> {
  await client.from("audit_log").insert({
    actor: entry.actor,
    action: entry.action,
    entity: entry.entity,
    entity_id: entry.entityId ?? null,
    diff: entry.diff ?? null,
  });
}

/** Adds a message to the outbox. Nothing here sends email inline. */
export async function queueEmail(
  client: SupabaseClient,
  message: { to: string; subject: string; body: string; sendAfter?: string },
): Promise<void> {
  await client.from("email_outbox").insert({
    to: message.to,
    subject: message.subject,
    body: message.body,
    status: "queued",
    send_after: message.sendAfter ?? new Date().toISOString(),
  });
}

export async function listBookingRequests(client: SupabaseClient) {
  const { data } = await client
    .from("booking_requests")
    .select("*")
    .order("created_at", { ascending: false });
  return (data ?? []) as BookingRequestRow[];
}

export async function getBookingRequest(
  client: SupabaseClient,
  id: string,
): Promise<BookingRequestRow | null> {
  const { data } = await client.from("booking_requests").select("*").eq("id", id).maybeSingle();
  return (data as BookingRequestRow | null) ?? null;
}

export async function getBookingRequestItems(
  client: SupabaseClient,
  requestId: string,
): Promise<BookingRequestItemRow[]> {
  const { data } = await client
    .from("booking_request_items")
    .select("*")
    .eq("request_id", requestId)
    .order("created_at");
  return (data ?? []) as BookingRequestItemRow[];
}

export async function getBookingEvents(
  client: SupabaseClient,
  requestId: string,
): Promise<BookingEventRow[]> {
  const { data } = await client
    .from("booking_events")
    .select("*")
    .eq("request_id", requestId)
    .order("created_at");
  return (data ?? []) as BookingEventRow[];
}

export async function getVouchersForRequest(
  client: SupabaseClient,
  requestId: string,
): Promise<Array<{ id: string; request_item_id: string; storage_path: string; created_at: string }>> {
  const items = await getBookingRequestItems(client, requestId);
  const ids = items.map((item) => item.id);
  if (ids.length === 0) return [];
  const { data } = await client
    .from("vouchers")
    .select("id, request_item_id, storage_path, created_at")
    .in("request_item_id", ids);
  return (data ?? []) as Array<{
    id: string;
    request_item_id: string;
    storage_path: string;
    created_at: string;
  }>;
}

export async function listPlanJobs(client: SupabaseClient): Promise<PlanJobRow[]> {
  const { data } = await client.from("plan_jobs").select("*").order("created_at", {
    ascending: false,
  });
  return (data ?? []) as PlanJobRow[];
}

export async function listDueEmails(
  client: SupabaseClient,
  limit = 20,
): Promise<EmailOutboxRow[]> {
  const { data } = await client
    .from("email_outbox")
    .select("*")
    .eq("status", "queued")
    .lte("send_after", new Date().toISOString())
    .order("send_after")
    .limit(limit);
  return (data ?? []) as EmailOutboxRow[];
}

export { pickDestination };
