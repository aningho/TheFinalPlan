/*
 * Creates a booking request from a cart item through the atomic
 * create_booking_request RPC (security definer, scoped to auth.uid()). Recomputes
 * the price, stores the immutable snapshot, seeds manual booking items, queues
 * admin emails and removes the cart item.
 */
import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  attachQuoteValidity,
  bookingSnapshotSchema,
  isoDateSchema,
  priceItinerary,
  travellersSchema,
} from "@tripbroker/core";
import { getPublishedPlan, getSettingsMap } from "@tripbroker/db";
import { getFxRateForWeb } from "@/lib/fx";
import { buildBookingItems } from "@/lib/request-items";
import { getSignedInUser, getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  cartItemId: z.string().uuid(),
  travellers: travellersSchema,
  startDate: isoDateSchema.optional(),
});

export async function POST(request: NextRequest) {
  const supabase = await getSupabaseServer();
  if (!supabase) return Response.json({ error: "supabase_not_configured" }, { status: 503 });
  const session = await getSignedInUser();
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Check traveller details", details: parsed.error.issues.slice(0, 4) },
      { status: 400 },
    );
  }
  const travellersInput = parsed.data.travellers;
  if (travellersInput.details.length > travellersInput.count) {
    return Response.json({ error: "More traveller names than travellers." }, { status: 400 });
  }
  const travellers = {
    count: travellersInput.count,
    details: travellersInput.details.slice(0, travellersInput.count),
  };

  const { data: cart } = await session.supabase
    .from("carts")
    .select("id")
    .eq("user_id", session.user.id)
    .maybeSingle();
  if (!cart) return Response.json({ error: "Cart not found" }, { status: 404 });

  const { data: cartItem } = await session.supabase
    .from("cart_items")
    .select("id, plan_id, start_date")
    .eq("id", parsed.data.cartItemId)
    .eq("cart_id", cart.id)
    .maybeSingle();
  if (!cartItem) return Response.json({ error: "Cart item not found" }, { status: 404 });

  const startDate = parsed.data.startDate ?? (cartItem.start_date as string | null);
  if (!startDate) {
    return Response.json({ error: "Pick a start date before sending the request." }, { status: 400 });
  }

  let plan;
  try {
    plan = await getPublishedPlan(session.supabase, cartItem.plan_id as string);
  } catch {
    plan = null;
  }
  if (!plan) {
    return Response.json(
      { error: "This plan is no longer published. Remove it from the cart and pick another." },
      { status: 409 },
    );
  }

  let settings;
  try {
    settings = await getSettingsMap(session.supabase, { publicOnly: true });
  } catch {
    return Response.json({ error: "Could not load pricing settings." }, { status: 503 });
  }
  const fxRate = await getFxRateForWeb(session.supabase, plan.currency);

  let priced;
  try {
    const price = priceItinerary(plan, startDate, travellers, settings, fxRate);
    priced = attachQuoteValidity(price, settings, new Date());
  } catch (error) {
    return Response.json(
      {
        error: `Could not compute the final quote: ${
          error instanceof Error ? error.message : "unknown error"
        }`,
      },
      { status: 422 },
    );
  }

  let snapshot;
  try {
    snapshot = bookingSnapshotSchema.parse({
      planId: plan.id,
      planVersion: plan.version,
      planTitle: plan.title ?? null,
      destinationName: plan.destinationName ?? null,
      mode: plan.mode,
      durationDays: plan.durationDays,
      startDate,
      travellers,
      price: priced,
      captured_at: new Date().toISOString(),
    });
  } catch {
    return Response.json({ error: "Could not build the request snapshot." }, { status: 500 });
  }

  const items = buildBookingItems(plan, startDate).map((seed) => ({
    ...seed,
    plan_item_id: seed.plan_item_id ?? null,
  }));

  const { data: requestId, error: rpcError } = await session.supabase.rpc(
    "create_booking_request",
    {
      p_cart_item_id: parsed.data.cartItemId,
      p_plan_id: plan.id,
      p_plan_version: plan.version,
      p_start_date: startDate,
      p_travellers: travellers,
      p_snapshot: snapshot,
      p_total_inr: priced.total.value,
      p_items: items,
    },
  );
  if (rpcError || !requestId) {
    return Response.json(
      { error: rpcError?.message ?? "Could not create the booking request." },
      { status: 500 },
    );
  }

  return Response.json({ requestId });
}
