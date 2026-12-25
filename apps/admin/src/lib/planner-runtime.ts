/*
 * Planner runtime for the admin app: builds the engine context from Supabase
 * (settings, destination, FX, Places cache) and env providers, claims a job
 * lock, runs one step, and persists the final draft into the normalized tables.
 * Service-role access is used here only, on the server.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordUsage, upsertFxRate, getFxRate } from "@tripbroker/db";
import { parsePlannerState, runPlannerStep, type PlannerContext, type PlannerPlacesStore, type PlannerState } from "@tripbroker/core/jobs";
import {
  createCurrencyProviderFromEnv,
  createLlmGatewayFromEnv,
  createPlacesProviderFromEnv,
  createRoutesProviderFromEnv,
  createWebSearchProviderFromEnv,
  type PlaceRecord,
  type UsageSink,
} from "@tripbroker/core/providers";
import { readNumberSetting, type SettingsMap, type PlanMode } from "@tripbroker/core";
import { getSettingsMap } from "@tripbroker/db";

const LOCK_SECONDS = 30;

export type PlanJobRow = {
  id: string;
  plan_id: string | null;
  target: unknown;
  status: "queued" | "running" | "done" | "failed";
  step: number;
  progress: number;
  state: unknown;
  error: string | null;
  locked_until: string | null;
};

type PlanTarget = {
  planId: string;
  destinationId: string;
  durationDays: number;
  mode: PlanMode;
  version: number;
};

function parseTarget(raw: unknown): PlanTarget {
  if (!raw || typeof raw !== "object") throw new Error("Job target is missing");
  const value = raw as Record<string, unknown>;
  const planId = String(value.planId ?? "");
  const destinationId = String(value.destinationId ?? "");
  const durationDays = Number(value.durationDays);
  const mode = value.mode === "luxury" ? "luxury" : "normal";
  const version = Number(value.version ?? 1);
  if (!planId || !destinationId || !Number.isInteger(durationDays) || durationDays <= 0) {
    throw new Error("Job target is invalid");
  }
  return { planId, destinationId, durationDays, mode, version };
}

function hintNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object" && "name" in item) {
        return String((item as { name: unknown }).name ?? "").trim();
      }
      return "";
    })
    .filter(Boolean);
}

function isPlaceRecord(value: unknown): value is PlaceRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.placeId === "string" && typeof record.name === "string";
}

export function createUsageSink(admin: SupabaseClient): UsageSink {
  return (usage) => {
    void recordUsage(admin, {
      provider: usage.provider,
      units: usage.units,
      cost: null,
      meta: usage.meta,
    });
  };
}

export function createSupabaseFxStore(admin: SupabaseClient) {
  return {
    async read(base: string, quote: string) {
      return getFxRate(admin, base, quote);
    },
    async write(rate: { base: string; quote: string; rate: number; fetched_at: string }) {
      await upsertFxRate(admin, rate);
    },
  };
}

function createSupabasePlacesStore(input: {
  admin: SupabaseClient;
  settings: SettingsMap;
  provider: ReturnType<typeof createPlacesProviderFromEnv>;
}): PlannerPlacesStore {
  let ttlHours = 24;
  try {
    ttlHours = readNumberSetting(input.settings, "places_cache_ttl_hours");
  } catch {
    ttlHours = 24;
  }

  const save = async (records: PlaceRecord[]) => {
    if (records.length === 0) return;
    const now = new Date();
    const expires = new Date(now.getTime() + ttlHours * 3_600_000).toISOString();
    await input.admin.from("places_cache").upsert(
      records.map((record) => ({
        place_id: record.placeId,
        fields: record,
        fetched_at: now.toISOString(),
        expires_at: expires,
      })),
    );
  };

  return {
    async load(ids: string[]): Promise<PlaceRecord[]> {
      if (ids.length === 0) return [];
      const nowISO = new Date().toISOString();
      const { data } = await input.admin
        .from("places_cache")
        .select("place_id, fields, expires_at")
        .in("place_id", ids);
      const cache = new Map<string, PlaceRecord>();
      const missing: string[] = [];
      for (const id of ids) {
        const row = ((data ?? []) as Array<{ place_id: string; fields: unknown; expires_at: string }>).find(
          (entry) => entry.place_id === id,
        );
        if (row && row.expires_at > nowISO && isPlaceRecord(row.fields)) {
          cache.set(id, row.fields);
        } else {
          missing.push(id);
        }
      }
      if (input.provider) {
        for (const id of missing) {
          try {
            const record = await input.provider.getPlace(id);
            if (record) {
              cache.set(id, record);
              await save([record]);
            }
          } catch {
            // A single failed hydration keeps the rest of the plan moving.
          }
        }
      }
      return ids.map((id) => cache.get(id)).filter((record): record is PlaceRecord => Boolean(record));
    },
    save,
  };
}

export async function buildPlannerContext(
  admin: SupabaseClient,
  job: PlanJobRow,
): Promise<PlannerContext> {
  const target = parseTarget(job.target);
  const settings = await getSettingsMap(admin);

  const { data: destinationRow } = await admin
    .from("destinations")
    .select("id, name, country_code, currency, default_hubs_hint")
    .eq("id", target.destinationId)
    .maybeSingle();
  if (!destinationRow) throw new Error("Destination not found for this job");

  const usageSink = createUsageSink(admin);
  const placesProvider = createPlacesProviderFromEnv(process.env, usageSink);
  if (!placesProvider) {
    throw new Error("GOOGLE_MAPS_API_KEY is not configured for Places.");
  }
  const routesProvider = createRoutesProviderFromEnv(process.env, usageSink);
  const webSearchProvider = createWebSearchProviderFromEnv(process.env, usageSink);
  const llm = createLlmGatewayFromEnv(process.env, usageSink);

  let fxRate = null;
  const currency = String(destinationRow.currency ?? "INR").toUpperCase();
  if (currency !== "INR") {
    try {
      const fxProvider = createCurrencyProviderFromEnv(process.env, createSupabaseFxStore(admin), usageSink);
      const rate = await fxProvider.getRate(currency, "INR");
      if (rate) fxRate = { base: rate.base, quote: rate.quote, rate: rate.rate };
    } catch {
      fxRate = null;
    }
  }

  return {
    settings,
    destination: {
      id: destinationRow.id,
      name: destinationRow.name,
      countryCode: destinationRow.country_code,
      currency,
      defaultHubsHint: hintNames(destinationRow.default_hubs_hint),
    },
    target,
    placesProvider,
    placesStore: createSupabasePlacesStore({ admin, settings, provider: placesProvider }),
    routesProvider,
    webSearchProvider,
    llm,
    fxRate,
    now: () => new Date(),
  };
}

export async function createJobForPlan(
  admin: SupabaseClient,
  plan: {
    id: string;
    destination_id: string;
    duration_days: number;
    mode: PlanMode;
    version: number;
  },
): Promise<{ jobId: string; reused: boolean }> {
  const { data: existing } = await admin
    .from("plan_jobs")
    .select("id")
    .eq("plan_id", plan.id)
    .in("status", ["queued", "running"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) return { jobId: existing.id as string, reused: true };

  const target: PlanTarget = {
    planId: plan.id,
    destinationId: plan.destination_id,
    durationDays: plan.duration_days,
    mode: plan.mode,
    version: plan.version,
  };
  const { data: job, error } = await admin
    .from("plan_jobs")
    .insert({
      plan_id: plan.id,
      target,
      status: "queued",
      step: 0,
      progress: 0,
      state: { completed: [] },
    })
    .select("id")
    .single();
  if (error || !job) throw new Error(error?.message ?? "Could not create plan job");
  return { jobId: job.id as string, reused: false };
}

type TaggedAmount = {
  value: number;
  currency?: string;
  source?: "live" | "web" | "estimate" | null;
  fetched_at?: string | null;
  source_url?: string | null;
  needs_verification?: boolean | null;
  reason?: string | null;
};

function priceColumns(price: TaggedAmount | null | undefined) {
  if (!price) {
    return {
      price: null,
      price_currency: null,
      source: null,
      fetched_at: null,
      source_url: null,
      needs_verification: false,
      reason: null,
    };
  }
  return {
    price: price.value,
    price_currency: price.currency ?? "INR",
    source: price.source ?? "estimate",
    fetched_at: price.fetched_at ?? null,
    source_url: price.source_url ?? null,
    needs_verification: price.needs_verification ?? false,
    reason: price.reason ?? null,
  };
}

/**
 * Saves the engine's draft into plans + plan_days + plan_items + hotels_stay +
 * transfers. Hubs are created/reused by (destination, name) and local hub ids
 * in the draft are remapped to database ids.
 */
export async function persistDraftPlan(
  admin: SupabaseClient,
  job: PlanJobRow,
  state: PlannerState,
  actor: string | null,
): Promise<void> {
  const target = parseTarget(job.target);
  if (!state.draft || !state.priceTemplate) throw new Error("Draft or price template is missing");

  const { data: plan, error: planError } = await admin
    .from("plans")
    .select("*")
    .eq("id", target.planId)
    .maybeSingle();
  if (planError || !plan) throw new Error("Plan row not found for this job");

  const hubIdMap = new Map<string, string>();
  for (const hub of state.hubs ?? []) {
    const { data: existingHub } = await admin
      .from("hubs")
      .select("id")
      .eq("destination_id", plan.destination_id)
      .eq("name", hub.name)
      .maybeSingle();
    if (existingHub) {
      hubIdMap.set(hub.id, existingHub.id as string);
      await admin
        .from("hubs")
        .update({ centre_place_id: hub.centrePlaceId })
        .eq("id", existingHub.id);
    } else {
      const { data: createdHub, error: hubError } = await admin
        .from("hubs")
        .insert({
          destination_id: plan.destination_id,
          name: hub.name,
          centre_place_id: hub.centrePlaceId,
        })
        .select("id")
        .single();
      if (hubError || !createdHub) throw new Error(hubError?.message ?? "Could not save hub");
      hubIdMap.set(hub.id, createdHub.id as string);
    }
  }
  const mapHub = (id: string | null | undefined) => (id ? (hubIdMap.get(id) ?? null) : null);

  const mappedDays = state.draft.days.map((day) => ({
    ...day,
    hubId: mapHub(day.hubId),
    items: day.items.map((item) => ({ ...item, hubId: mapHub(item.hubId) })),
  }));
  const mappedStays = state.draft.hotelsStay.map((stay) => ({
    ...stay,
    hubId: mapHub(stay.hubId),
  }));
  const mappedTransfers = state.draft.transfers.map((transfer) => ({
    ...transfer,
    fromHubId: mapHub(transfer.fromHubId),
    toHubId: mapHub(transfer.toHubId),
  }));
  const mappedDraft = {
    title: state.draft.title ?? null,
    days: mappedDays,
    hotelsStay: mappedStays,
    transfers: mappedTransfers,
  };

  await admin.from("plan_items").delete().eq("plan_id", plan.id);
  await admin.from("plan_days").delete().eq("plan_id", plan.id);
  await admin.from("hotels_stay").delete().eq("plan_id", plan.id);
  await admin.from("transfers").delete().eq("plan_id", plan.id);

  const dayRows = mappedDays.map((day) => ({
    plan_id: plan.id,
    day_number: day.dayNumber,
    date_offset: day.dateOffset,
    hub_id: day.hubId,
    title: day.title ?? null,
    summary: day.summary ?? null,
  }));
  const { data: insertedDays, error: daysError } = await admin
    .from("plan_days")
    .insert(dayRows)
    .select("id, day_number");
  if (daysError || !insertedDays) throw new Error(daysError?.message ?? "Could not save plan days");
  const dayIdByNumber = new Map(
    (insertedDays as Array<{ id: string; day_number: number }>).map((row) => [row.day_number, row.id]),
  );

  const itemRows = mappedDays.flatMap((day) =>
    day.items.map((item) => {
      const price = priceColumns(item.price ?? null);
      return {
        plan_id: plan.id,
        plan_day_id: dayIdByNumber.get(day.dayNumber) ?? null,
        day_number: day.dayNumber,
        position: item.position,
        slot: item.slot ?? null,
        kind: item.kind,
        place_id: item.placeId ?? null,
        name: item.name,
        notes: item.notes ?? null,
        hub_id: item.hubId ?? null,
        meal_type: item.mealType ?? null,
        start_time: item.startTime ? `${item.startTime}:00` : null,
        end_time: item.endTime ? `${item.endTime}:00` : null,
        price_ref: item.priceRef ?? null,
        ...price,
      };
    }),
  );
  if (itemRows.length > 0) {
    const { error: itemsError } = await admin.from("plan_items").insert(itemRows);
    if (itemsError) throw new Error(itemsError.message);
  }

  if (mappedStays.length > 0) {
    const stayRows = mappedStays.map((stay) => {
      const price = priceColumns(stay.nightlyPrice ?? null);
      return {
        plan_id: plan.id,
        hub_id: stay.hubId ?? null,
        place_id: stay.placeId ?? null,
        hotel_name: null,
        check_in_offset: stay.checkInOffset,
        check_out_offset: stay.checkOutOffset,
        nightly_price: price.price,
        price_currency: price.price_currency,
        source: price.source,
        fetched_at: price.fetched_at,
        source_url: price.source_url,
        needs_verification: price.needs_verification,
        reason: price.reason,
      };
    });
    const { error: stayError } = await admin.from("hotels_stay").insert(stayRows);
    if (stayError) throw new Error(stayError.message);
  }

  if (mappedTransfers.length > 0) {
    const transferRows = mappedTransfers.map((transfer) => {
      const price = priceColumns(transfer.price ?? null);
      return {
        plan_id: plan.id,
        from_hub_id: transfer.fromHubId ?? null,
        to_hub_id: transfer.toHubId ?? null,
        mode: transfer.mode,
        distance_km: transfer.distanceKm ?? null,
        duration_minutes: transfer.durationMinutes ?? null,
        price: price.price,
        price_currency: price.price_currency,
        source: price.source,
        fetched_at: price.fetched_at,
        source_url: price.source_url,
        needs_verification: price.needs_verification,
        reason: price.reason,
        from_day_offset: transfer.fromDayOffset ?? null,
        to_day_offset: transfer.toDayOffset ?? null,
      };
    });
    const { error: transferError } = await admin.from("transfers").insert(transferRows);
    if (transferError) throw new Error(transferError.message);
  }

  const { error: updateError } = await admin
    .from("plans")
    .update({
      title: state.draft.title ?? null,
      itinerary: mappedDraft,
      price_template: state.priceTemplate,
      generated_at: new Date().toISOString(),
      status: "draft",
      published_at: null,
    })
    .eq("id", plan.id);
  if (updateError) throw new Error(updateError.message);

  await admin.from("audit_log").insert({
    actor,
    action: "plan.generated",
    entity: "plans",
    entity_id: plan.id,
    diff: { version: target.version, step: state.completed.length },
  });
}

export type TickResult = {
  status: "done" | "running" | "failed" | "busy" | "not_found";
  progress: number;
  step: string | null;
  error?: string;
};

/** Claims the job lock atomically and runs exactly one planner step. */
export async function tickJob(
  admin: SupabaseClient,
  jobId: string,
  actor: string | null,
): Promise<TickResult> {
  const { data: jobRow } = await admin.from("plan_jobs").select("*").eq("id", jobId).maybeSingle();
  if (!jobRow) return { status: "not_found", progress: 0, step: null };
  const job = jobRow as PlanJobRow;
  if (job.status === "done") return { status: "done", progress: 100, step: null };
  if (job.status === "failed") {
    return { status: "failed", progress: job.progress, step: null, error: job.error ?? "failed" };
  }

  const nowISO = new Date().toISOString();
  const lockUntil = new Date(Date.now() + LOCK_SECONDS * 1000).toISOString();
  const { data: claimed, error: claimError } = await admin
    .from("plan_jobs")
    .update({ status: "running", locked_until: lockUntil })
    .eq("id", jobId)
    .in("status", ["queued", "running"])
    .or(`locked_until.is.null,locked_until.lt.${nowISO}`)
    .select("*")
    .maybeSingle();
  if (claimError || !claimed) {
    return { status: "busy", progress: job.progress, step: null };
  }
  const claimedJob = claimed as PlanJobRow;

  try {
    const ctx = await buildPlannerContext(admin, claimedJob);
    const state = parsePlannerState(claimedJob.state);
    const result = await runPlannerStep(ctx, state);

    if (result.done) {
      await persistDraftPlan(admin, claimedJob, result.state, actor);
    }

    await admin
      .from("plan_jobs")
      .update({
        status: result.done ? "done" : "queued",
        step: result.state.completed.length,
        progress: result.progress,
        state: result.state,
        error: null,
        locked_until: null,
      })
      .eq("id", jobId);

    return {
      status: result.done ? "done" : "running",
      progress: result.progress,
      step: result.step,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await admin
      .from("plan_jobs")
      .update({ status: "failed", error: message.slice(0, 600), locked_until: null })
      .eq("id", jobId);
    return { status: "failed", progress: claimedJob.progress, step: null, error: message };
  }
}
