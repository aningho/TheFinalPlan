"use server";

/*
 * All admin mutations run as server actions. Each one re-checks role = admin
 * AND aal2 on the server, writes audit_log (and booking_events where relevant),
 * queues emails into email_outbox instead of sending inline, and revalidates
 * the affected pages.
 */
import { revalidatePath } from "next/cache";
import {
  BRAND,
  bookingSnapshotSchema,
  bookingStatusSchema,
  buildSampleSupplierLink,
  finalItineraryEmail,
  formatInr,
  newRequestAdminEmail,
  paymentStatusSchema,
  priceChangedEmail,
  priceItinerary,
  readNumberSetting,
  requestStatusUserEmail,
  templatePlaceholders,
  travellersSchema,
} from "@tripbroker/core";
import { createCurrencyProviderFromEnv } from "@tripbroker/core/providers";
import {
  getBookingRequest,
  getFxRate,
  getPlanById,
  getSettingsMap,
  getSettingsRows,
  queueEmail,
  recordAudit,
  upsertFxRate,
} from "@tripbroker/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminContext } from "@/lib/auth";
import type { ActionState } from "@/lib/action-state";
import { decidePublish } from "@/lib/publish-decision";

const NOT_AUTHORIZED: ActionState = {
  ok: false,
  message: "Not authorized: admin role and MFA are required.",
};

const ALLOWED_PLACEHOLDERS = new Set([
  "checkin",
  "checkout",
  "adults",
  "rooms",
  "hotel_name",
  "city",
  "from",
  "to",
  "date",
]);

type Admin = Extract<Awaited<ReturnType<typeof getAdminContext>>, { status: "ok" }>;

async function adminContext(): Promise<Admin | null> {
  const ctx = await getAdminContext();
  return ctx.status === "ok" ? ctx : null;
}

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function numberValue(formData: FormData, key: string): number | null {
  const raw = text(formData, key);
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function appUrl(path: string): string {
  return `https://${BRAND.domainPlaceholder}${path}`;
}

async function emailForUser(admin: SupabaseClient, userId: string): Promise<string | null> {
  try {
    const { data } = await admin.auth.admin.getUserById(userId);
    return data.user?.email ?? null;
  } catch {
    return null;
  }
}

async function appendHistory(
  admin: SupabaseClient,
  input: {
    key: string;
    value: unknown;
    description: string | null;
    category: string | null;
    isPublic: boolean;
    reviewedAt: string | null;
    reviewedBy: string | null;
    changedBy: string;
  },
): Promise<void> {
  await admin.from("settings_history").insert({
    key: input.key,
    value: input.value,
    description: input.description,
    category: input.category,
    is_public: input.isPublic,
    reviewed_at: input.reviewedAt,
    reviewed_by: input.reviewedBy,
    changed_by: input.changedBy,
  });
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function saveSettingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const key = text(formData, "key");
  const description = text(formData, "description");
  const rawValue = text(formData, "value");
  const isPublic = formData.get("is_public") === "on";
  if (!key) return { ok: false, message: "Setting key is missing." };

  let value: unknown;
  try {
    value = JSON.parse(rawValue);
  } catch {
    return { ok: false, message: "Value must be valid JSON (for example 10, \"text\" or {\"a\": 1})." };
  }

  const { data: existing } = await ctx.admin
    .from("settings")
    .select("key, value, description, category, is_public, reviewed_at, reviewed_by")
    .eq("key", key)
    .maybeSingle();
  if (!existing) return { ok: false, message: "Unknown setting key." };

  const changed = JSON.stringify(existing.value) !== JSON.stringify(value);
  const reviewedAt = changed ? null : (existing.reviewed_at as string | null);
  const reviewedBy = changed ? null : (existing.reviewed_by as string | null);

  const { error } = await ctx.admin
    .from("settings")
    .update({
      value,
      description: description || null,
      is_public: isPublic,
      reviewed_at: reviewedAt,
      reviewed_by: reviewedBy,
      updated_by: ctx.userId,
    })
    .eq("key", key);
  if (error) return { ok: false, message: error.message };

  await appendHistory(ctx.admin, {
    key,
    value,
    description: description || null,
    category: existing.category,
    isPublic,
    reviewedAt,
    reviewedBy,
    changedBy: ctx.userId,
  });
  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "setting.updated",
    entity: "settings",
    entityId: key,
    diff: { before: existing.value, after: value, reviewReset: changed && Boolean(existing.reviewed_at) },
  });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: changed
      ? "Setting saved. It is unreviewed again until you mark it reviewed."
      : "Setting saved.",
  };
}

export async function reviewSettingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const key = text(formData, "key");
  if (!key) return { ok: false, message: "Setting key is missing." };

  const { data: existing } = await ctx.admin
    .from("settings")
    .select("key, value, description, category, is_public")
    .eq("key", key)
    .maybeSingle();
  if (!existing) return { ok: false, message: "Unknown setting key." };

  const now = new Date().toISOString();
  const { error } = await ctx.admin
    .from("settings")
    .update({ reviewed_at: now, reviewed_by: ctx.userId })
    .eq("key", key);
  if (error) return { ok: false, message: error.message };

  await appendHistory(ctx.admin, {
    key,
    value: existing.value,
    description: existing.description,
    category: existing.category,
    isPublic: Boolean(existing.is_public),
    reviewedAt: now,
    reviewedBy: ctx.userId,
    changedBy: ctx.userId,
  });
  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "setting.reviewed",
    entity: "settings",
    entityId: key,
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `Marked ${key} as reviewed.` };
}

export async function saveSupplierTemplateAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const id = text(formData, "id");
  const supplier = text(formData, "supplier");
  const category = text(formData, "category").toLowerCase();
  const urlTemplate = text(formData, "url_template");
  const notes = text(formData, "notes");
  if (!supplier || !category || !urlTemplate) {
    return { ok: false, message: "Supplier, category and URL template are required." };
  }

  const placeholders = templatePlaceholders(urlTemplate);
  if (placeholders.length === 0) {
    return { ok: false, message: "Template must include at least one {placeholder}." };
  }
  for (const placeholder of placeholders) {
    if (!ALLOWED_PLACEHOLDERS.has(placeholder)) {
      return { ok: false, message: `Unsupported placeholder {${placeholder}}.` };
    }
  }
  try {
    buildSampleSupplierLink(urlTemplate, todayISO());
  } catch (error) {
    return {
      ok: false,
      message: `Template cannot produce a valid https link: ${
        error instanceof Error ? error.message : "unknown error"
      }`,
    };
  }

  let verifiedOn: string | null = null;
  if (id) {
    const { data: existing } = await ctx.admin
      .from("supplier_link_templates")
      .select("id, url_template, verified_on")
      .eq("id", id)
      .maybeSingle();
    if (!existing) return { ok: false, message: "Supplier template not found." };
    verifiedOn = existing.url_template === urlTemplate ? (existing.verified_on as string | null) : null;
    const { error } = await ctx.admin
      .from("supplier_link_templates")
      .update({ supplier, category, url_template: urlTemplate, placeholders, verified_on: verifiedOn, notes: notes || null })
      .eq("id", id);
    if (error) return { ok: false, message: error.message };
  } else {
    const { error } = await ctx.admin.from("supplier_link_templates").insert({
      supplier,
      category,
      url_template: urlTemplate,
      placeholders,
      verified_on: null,
      notes: notes || null,
    });
    if (error) return { ok: false, message: error.message };
  }

  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: id ? "supplier_template.updated" : "supplier_template.created",
    entity: "supplier_link_templates",
    entityId: id || null,
    diff: { supplier, category, verifiedOn },
  });
  revalidatePath("/settings");
  return { ok: true, message: "Supplier template saved. Test the link before marking it verified." };
}

export async function verifySupplierTemplateAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const id = text(formData, "id");
  if (!id) return { ok: false, message: "Template id is missing." };
  const { data: existing } = await ctx.admin
    .from("supplier_link_templates")
    .select("id, url_template")
    .eq("id", id)
    .maybeSingle();
  if (!existing) return { ok: false, message: "Supplier template not found." };
  try {
    buildSampleSupplierLink(existing.url_template, todayISO());
  } catch (error) {
    return {
      ok: false,
      message: `Link still fails: ${error instanceof Error ? error.message : "unknown error"}`,
    };
  }
  const { error } = await ctx.admin
    .from("supplier_link_templates")
    .update({ verified_on: todayISO() })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "supplier_template.verified",
    entity: "supplier_link_templates",
    entityId: id,
    diff: { verified_on: todayISO() },
  });
  revalidatePath("/settings");
  return { ok: true, message: "Template marked verified today." };
}

// ---------------------------------------------------------------------------
// Destinations
// ---------------------------------------------------------------------------

export async function saveDestinationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const id = text(formData, "id");
  const countryCode = text(formData, "country_code").toUpperCase();
  const name = text(formData, "name");
  const currency = text(formData, "currency").toUpperCase();
  const hubsText = text(formData, "hubs");
  const isActive = formData.get("is_active") === "on";

  if (!/^[A-Z]{2,3}$/.test(countryCode)) return { ok: false, message: "Country code must be 2-3 letters." };
  if (!name) return { ok: false, message: "Destination name is required." };
  if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, message: "Currency must be a 3-letter code." };
  const hubs = hubsText
    .split(/[\n,]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((hubName) => ({ name: hubName }));

  const row = {
    country_code: countryCode,
    name,
    currency,
    default_hubs_hint: hubs,
    is_active: isActive,
  };

  const result = id
    ? await ctx.admin.from("destinations").update(row).eq("id", id)
    : await ctx.admin.from("destinations").insert(row);
  if (result.error) return { ok: false, message: result.error.message };

  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: id ? "destination.updated" : "destination.created",
    entity: "destinations",
    entityId: id || null,
    diff: row,
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Destination saved." };
}

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------

export async function updatePlanTextAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const planId = text(formData, "planId");
  const title = text(formData, "title");
  if (!planId) return { ok: false, message: "Plan id is missing." };

  const plan = await getPlanById(ctx.admin, planId);
  if (!plan) return { ok: false, message: "Plan not found." };
  if (plan.status !== "draft" && plan.status !== "review") {
    return { ok: false, message: "Only draft or review versions can be edited. Regenerate a new version." };
  }

  const days = plan.days.map((day) => ({
    ...day,
    title: text(formData, `day_title_${day.dayNumber}`) || null,
    summary: text(formData, `day_summary_${day.dayNumber}`) || null,
  }));

  const { error: planError } = await ctx.admin
    .from("plans")
    .update({ title: title || null, itinerary: { title: title || null, days, hotelsStay: plan.hotelsStay, transfers: plan.transfers } })
    .eq("id", planId);
  if (planError) return { ok: false, message: planError.message };

  for (const day of days) {
    await ctx.admin
      .from("plan_days")
      .update({ title: day.title, summary: day.summary })
      .eq("plan_id", planId)
      .eq("day_number", day.dayNumber);
  }

  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "plan.text_updated",
    entity: "plans",
    entityId: planId,
    diff: { title, dayCount: days.length },
  });
  revalidatePath(`/plans/${planId}`);
  revalidatePath("/plans");
  return { ok: true, message: "Plan text saved." };
}

export async function publishPlanAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const planId = text(formData, "planId");
  if (!planId) return { ok: false, message: "Plan id is missing." };

  const { data: plan } = await ctx.admin.from("plans").select("id, status").eq("id", planId).maybeSingle();
  if (!plan) return { ok: false, message: "Plan not found." };

  const settings = await getSettingsRows(ctx.admin);
  const decision = decidePublish({ planStatus: plan.status, settings });
  if (!decision.allowed) return { ok: false, message: decision.message };

  const { error } = await ctx.admin
    .from("plans")
    .update({ status: "published", published_at: new Date().toISOString() })
    .eq("id", planId);
  if (error) return { ok: false, message: error.message };

  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "plan.published",
    entity: "plans",
    entityId: planId,
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Plan published." };
}

export async function archivePlanAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const planId = text(formData, "planId");
  if (!planId) return { ok: false, message: "Plan id is missing." };
  const { error } = await ctx.admin
    .from("plans")
    .update({ status: "archived", published_at: null })
    .eq("id", planId);
  if (error) return { ok: false, message: error.message };
  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "plan.archived",
    entity: "plans",
    entityId: planId,
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Plan archived." };
}

// ---------------------------------------------------------------------------
// Booking requests
// ---------------------------------------------------------------------------

export async function updateRequestStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const requestId = text(formData, "requestId");
  const parsedStatus = bookingStatusSchema.safeParse(text(formData, "status"));
  const note = text(formData, "note");
  if (!requestId) return { ok: false, message: "Request id is missing." };
  if (!parsedStatus.success) return { ok: false, message: "Invalid status." };

  const request = await getBookingRequest(ctx.admin, requestId);
  if (!request) return { ok: false, message: "Request not found." };

  const { error } = await ctx.admin
    .from("booking_requests")
    .update({ status: parsedStatus.data })
    .eq("id", requestId);
  if (error) return { ok: false, message: error.message };

  await ctx.admin.from("booking_events").insert({
    request_id: requestId,
    status: parsedStatus.data,
    note: note || null,
    actor: ctx.userId,
  });
  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "booking_request.status_changed",
    entity: "booking_requests",
    entityId: requestId,
    diff: { from: request.status, to: parsedStatus.data, note: note || null },
  });

  const userEmail = await emailForUser(ctx.admin, request.user_id);
  if (userEmail) {
    const content = requestStatusUserEmail({
      brandName: BRAND.name,
      requestId,
      status: parsedStatus.data,
      note: note || null,
      userUrl: appUrl(`/requests/${requestId}`),
    });
    await queueEmail(ctx.admin, { to: userEmail, ...content });
  }

  revalidatePath("/requests");
  revalidatePath(`/requests/${requestId}`);
  return { ok: true, message: `Status updated to ${parsedStatus.data}; status email queued.` };
}

export async function updatePaymentStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const requestId = text(formData, "requestId");
  const parsed = paymentStatusSchema.safeParse(text(formData, "paymentStatus"));
  if (!requestId) return { ok: false, message: "Request id is missing." };
  if (!parsed.success) return { ok: false, message: "Invalid payment status." };

  const { error } = await ctx.admin
    .from("booking_requests")
    .update({ payment_status: parsed.data })
    .eq("id", requestId);
  if (error) return { ok: false, message: error.message };
  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "booking_request.payment_status_changed",
    entity: "booking_requests",
    entityId: requestId,
    diff: { payment_status: parsed.data },
  });
  revalidatePath(`/requests/${requestId}`);
  return { ok: true, message: `Payment status set to ${parsed.data} (manual record only).` };
}

export async function saveRequestNotesAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const requestId = text(formData, "requestId");
  const notes = text(formData, "adminNotes");
  if (!requestId) return { ok: false, message: "Request id is missing." };
  const { error } = await ctx.admin
    .from("booking_requests")
    .update({ admin_notes: notes || null })
    .eq("id", requestId);
  if (error) return { ok: false, message: error.message };
  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "booking_request.notes_saved",
    entity: "booking_requests",
    entityId: requestId,
  });
  revalidatePath(`/requests/${requestId}`);
  return { ok: true, message: "Admin notes saved." };
}

async function insertItemEvent(
  admin: SupabaseClient,
  requestId: string,
  actorId: string,
  note: string,
  status?: string,
): Promise<void> {
  let eventStatus = status;
  if (!eventStatus) {
    const request = await getBookingRequest(admin, requestId);
    eventStatus = request?.status ?? "in_progress";
  }
  await admin.from("booking_events").insert({
    request_id: requestId,
    status: eventStatus,
    note,
    actor: actorId,
  });
}

export async function verifyItemPriceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const itemId = text(formData, "itemId");
  const requestId = text(formData, "requestId");
  const actualPrice = numberValue(formData, "actualPrice");
  const note = text(formData, "note");
  if (!itemId || !requestId) return { ok: false, message: "Item or request id is missing." };
  if (actualPrice === null || actualPrice < 0) {
    return { ok: false, message: "Enter the real price as a non-negative number." };
  }

  const { data: item } = await ctx.admin
    .from("booking_request_items")
    .select("id, name, notes")
    .eq("id", itemId)
    .maybeSingle();
  if (!item) return { ok: false, message: "Request item not found." };

  const { error } = await ctx.admin
    .from("booking_request_items")
    .update({
      actual_price: actualPrice,
      currency: "INR",
      notes: note ? [item.notes, `Verified on page: ${note}`].filter(Boolean).join("\n") : item.notes,
    })
    .eq("id", itemId);
  if (error) return { ok: false, message: error.message };

  await insertItemEvent(
    ctx.admin,
    requestId,
    ctx.userId,
    `Price verified for ${item.name}: ${formatInr(actualPrice)}${note ? ` (${note})` : ""}`,
  );
  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "booking_request_item.price_verified",
    entity: "booking_request_items",
    entityId: itemId,
    diff: { actual_price: actualPrice, note: note || null },
  });
  revalidatePath(`/requests/${requestId}`);
  return { ok: true, message: "Real price recorded for this item." };
}

export async function markItemBookedAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const itemId = text(formData, "itemId");
  const requestId = text(formData, "requestId");
  const confirmationNumber = text(formData, "confirmationNumber");
  const actualPrice = numberValue(formData, "actualPrice");
  const note = text(formData, "note");
  if (!itemId || !requestId) return { ok: false, message: "Item or request id is missing." };
  if (!confirmationNumber) return { ok: false, message: "Confirmation number is required." };
  if (actualPrice === null || actualPrice < 0) {
    return { ok: false, message: "Enter the actual price as a non-negative number." };
  }

  const { data: item } = await ctx.admin
    .from("booking_request_items")
    .select("id, name, notes")
    .eq("id", itemId)
    .eq("request_id", requestId)
    .maybeSingle();
  if (!item) return { ok: false, message: "Request item not found." };

  let voucherPath: string | null = null;
  const voucher = formData.get("voucher");
  if (voucher && typeof voucher === "object" && "size" in voucher && Number(voucher.size) > 0) {
    const file = voucher as File;
    const safeName = (file.name || "voucher").replace(/[^a-zA-Z0-9._-]/g, "_");
    voucherPath = `${requestId}/${itemId}/${Date.now()}-${safeName}`;
    let uploadError: { message: string } | null = null;
    try {
      const bytes = await file.arrayBuffer();
      const result = await ctx.admin.storage
        .from("vouchers")
        .upload(voucherPath, bytes, {
          contentType: file.type || "application/octet-stream",
          upsert: false,
        });
      uploadError = result.error;
    } catch (error) {
      uploadError = { message: error instanceof Error ? error.message : "Upload failed" };
    }
    if (uploadError) return { ok: false, message: `Voucher upload failed: ${uploadError.message}` };
    const { error: voucherError } = await ctx.admin.from("vouchers").insert({
      request_item_id: itemId,
      storage_path: voucherPath,
      uploaded_by: ctx.userId,
    });
    if (voucherError) return { ok: false, message: voucherError.message };
  }

  const { error } = await ctx.admin
    .from("booking_request_items")
    .update({
      status: "booked",
      confirmation_number: confirmationNumber,
      actual_price: actualPrice,
      currency: "INR",
      booked_at: new Date().toISOString(),
      notes: note ? [item.notes, note].filter(Boolean).join("\n") : item.notes,
    })
    .eq("id", itemId);
  if (error) return { ok: false, message: error.message };

  const request = await getBookingRequest(ctx.admin, requestId);
  if (request && request.status === "new") {
    await ctx.admin.from("booking_requests").update({ status: "in_progress" }).eq("id", requestId);
    await ctx.admin.from("booking_events").insert({
      request_id: requestId,
      status: "in_progress",
      note: `First item booked: ${item.name}`,
      actor: ctx.userId,
    });
  } else {
    await insertItemEvent(ctx.admin, requestId, ctx.userId, `Item booked: ${item.name} (${confirmationNumber})`);
  }

  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "booking_request_item.booked",
    entity: "booking_request_items",
    entityId: itemId,
    diff: {
      confirmation_number: confirmationNumber,
      actual_price: actualPrice,
      voucher_path: voucherPath,
    },
  });
  revalidatePath("/requests");
  revalidatePath(`/requests/${requestId}`);
  return { ok: true, message: "Item marked as booked." };
}

export async function reportItemProblemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const itemId = text(formData, "itemId");
  const requestId = text(formData, "requestId");
  const note = text(formData, "note");
  if (!itemId || !requestId) return { ok: false, message: "Item or request id is missing." };
  if (!note) return { ok: false, message: "Describe the problem so the customer can be told." };

  const { data: item } = await ctx.admin
    .from("booking_request_items")
    .select("id, name, notes")
    .eq("id", itemId)
    .maybeSingle();
  if (!item) return { ok: false, message: "Request item not found." };

  const { error } = await ctx.admin
    .from("booking_request_items")
    .update({ status: "problem", notes: [item.notes, `Problem: ${note}`].filter(Boolean).join("\n") })
    .eq("id", itemId);
  if (error) return { ok: false, message: error.message };

  await ctx.admin.from("booking_requests").update({ status: "problem" }).eq("id", requestId);
  await ctx.admin.from("booking_events").insert({
    request_id: requestId,
    status: "problem",
    note: `Problem reported for ${item.name}: ${note}`,
    actor: ctx.userId,
  });
  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "booking_request_item.problem_reported",
    entity: "booking_request_items",
    entityId: itemId,
    diff: { note },
  });
  revalidatePath("/requests");
  revalidatePath(`/requests/${requestId}`);
  return { ok: true, message: "Problem reported and request marked as problem." };
}

export async function recheckRequestPricesAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const requestId = text(formData, "requestId");
  if (!requestId) return { ok: false, message: "Request id is missing." };

  const request = await getBookingRequest(ctx.admin, requestId);
  if (!request) return { ok: false, message: "Request not found." };

  try {
    const snapshot = bookingSnapshotSchema.parse(request.snapshot);
    const travellers = travellersSchema.parse(request.travellers);
    const plan = await getPlanById(ctx.admin, request.plan_id);
    if (!plan) return { ok: false, message: "The plan for this request no longer exists." };
    const settings = await getSettingsMap(ctx.admin);

    let fxRate = null;
    if ((plan.currency ?? "INR").toUpperCase() !== "INR") {
      const currencyProvider = createCurrencyProviderFromEnv(
        process.env,
        {
          read: (base, quote) => getFxRate(ctx.admin, base, quote),
          write: async (rate) => {
            await upsertFxRate(ctx.admin, rate);
          },
        },
        (usage) => {
          void ctx.admin.from("usage_log").insert({
            provider: usage.provider,
            units: usage.units,
            cost_estimate: null,
            meta: usage.meta ?? null,
          });
        },
      );
      const rate = await currencyProvider.getRate(plan.currency ?? "INR", "INR");
      if (rate) fxRate = { base: rate.base, quote: rate.quote, rate: rate.rate };
    }

    const fresh = priceItinerary(plan, request.start_date, travellers, settings, fxRate);
    const oldTotal = snapshot.price.total.value;
    const newTotal = fresh.total.value;
    const changePct = oldTotal > 0 ? (Math.abs(newTotal - oldTotal) / oldTotal) * 100 : 0;
    const threshold = readNumberSetting(settings, "price_change_alert_pct");
    const now = new Date().toISOString();

    await ctx.admin
      .from("booking_requests")
      .update({ price_checked_at: now })
      .eq("id", requestId);
    await insertItemEvent(
      ctx.admin,
      requestId,
      ctx.userId,
      `Prices re-checked: ${formatInr(oldTotal)} -> ${formatInr(newTotal)} (${changePct.toFixed(1)}%)`,
    );
    await recordAudit(ctx.admin, {
      actor: ctx.userId,
      action: "booking_request.prices_rechecked",
      entity: "booking_requests",
      entityId: requestId,
      diff: { oldTotal, newTotal, changePct, threshold },
    });

    let alertQueued = false;
    if (changePct > threshold && ctx.email) {
      const content = priceChangedEmail({
        brandName: BRAND.name,
        requestId,
        oldTotalInr: oldTotal,
        newTotalInr: newTotal,
        changePct,
        adminUrl: appUrl(`/requests/${requestId}`),
      });
      await queueEmail(ctx.admin, { to: ctx.email, ...content });
      alertQueued = true;
    }

    revalidatePath(`/requests/${requestId}`);
    return {
      ok: true,
      message:
        changePct > threshold
          ? `Price changed by ${changePct.toFixed(1)}% (${formatInr(oldTotal)} -> ${formatInr(newTotal)}). ${
              alertQueued ? "Alert email queued." : "No admin email available for the alert."
            }`
          : `No material change (${formatInr(oldTotal)} -> ${formatInr(newTotal)}, ${changePct.toFixed(1)}%).`,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Could not re-check prices.",
    };
  }
}

export async function sendFinalItineraryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const requestId = text(formData, "requestId");
  if (!requestId) return { ok: false, message: "Request id is missing." };

  const request = await getBookingRequest(ctx.admin, requestId);
  if (!request) return { ok: false, message: "Request not found." };
  const snapshot = bookingSnapshotSchema.safeParse(request.snapshot);
  const userEmail = await emailForUser(ctx.admin, request.user_id);
  if (!userEmail) return { ok: false, message: "The customer has no email address on file." };

  const content = finalItineraryEmail({
    brandName: BRAND.name,
    requestId,
    startDate: request.start_date,
    totalInr: Number(request.total_inr),
    destinationName: snapshot.success ? snapshot.data.destinationName : null,
    userUrl: appUrl(`/requests/${requestId}`),
  });
  await queueEmail(ctx.admin, { to: userEmail, ...content });
  await insertItemEvent(ctx.admin, requestId, ctx.userId, "Final itinerary email queued for the customer.");
  await recordAudit(ctx.admin, {
    actor: ctx.userId,
    action: "booking_request.final_itinerary_queued",
    entity: "booking_requests",
    entityId: requestId,
  });
  revalidatePath(`/requests/${requestId}`);
  return { ok: true, message: "Final itinerary email queued for the customer." };
}

/** New-request admin notification helper used by the user site? Not here. */
export async function queueNewRequestAdminAlert(formData: FormData): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return NOT_AUTHORIZED;
  const requestId = text(formData, "requestId");
  const request = await getBookingRequest(ctx.admin, requestId);
  if (!request || !ctx.email) return { ok: false, message: "Request or admin email unavailable." };
  const snapshot = bookingSnapshotSchema.safeParse(request.snapshot);
  const content = newRequestAdminEmail({
    brandName: BRAND.name,
    requestId,
    startDate: request.start_date,
    totalInr: Number(request.total_inr),
    destinationName: snapshot.success ? snapshot.data.destinationName : null,
    adminUrl: appUrl(`/requests/${requestId}`),
  });
  await queueEmail(ctx.admin, { to: ctx.email, ...content });
  return { ok: true, message: "Admin notification queued." };
}
