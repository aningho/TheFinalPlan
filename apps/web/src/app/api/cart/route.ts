/*
 * Cart API: adds a published plan (date + travellers + price snapshot) to the
 * signed-in user's cart using their RLS-scoped session client. Guests get 401
 * so the client can redirect to /login.
 */
import type { NextRequest } from "next/server";
import { z } from "zod";
import { isoDateSchema, priceBreakdownSchema, travellersSchema } from "@tripbroker/core";
import { getPublishedPlan } from "@tripbroker/db";
import { getSignedInUser, getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const addSchema = z.object({
  planId: z.string().uuid(),
  startDate: isoDateSchema,
  travellers: travellersSchema,
  priceSnapshot: priceBreakdownSchema.optional(),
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
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid cart item" }, { status: 400 });
  }

  let plan;
  try {
    plan = await getPublishedPlan(session.supabase, parsed.data.planId);
  } catch {
    plan = null;
  }
  if (!plan) return Response.json({ error: "Plan not found" }, { status: 404 });

  let cartId: string | null = null;
  const { data: existingCart } = await session.supabase
    .from("carts")
    .select("id")
    .eq("user_id", session.user.id)
    .maybeSingle();
  if (existingCart) {
    cartId = existingCart.id as string;
  } else {
    const { data: createdCart, error: cartError } = await session.supabase
      .from("carts")
      .insert({ user_id: session.user.id })
      .select("id")
      .single();
    if (cartError || !createdCart) {
      return Response.json(
        { error: cartError?.message ?? "Could not create the cart" },
        { status: 500 },
      );
    }
    cartId = createdCart.id as string;
  }

  const { data: item, error: itemError } = await session.supabase
    .from("cart_items")
    .insert({
      cart_id: cartId,
      plan_id: plan.id,
      start_date: parsed.data.startDate,
      travellers: parsed.data.travellers,
      price_snapshot: parsed.data.priceSnapshot ?? null,
    })
    .select("id")
    .single();
  if (itemError || !item) {
    return Response.json(
      { error: itemError?.message ?? "Could not add the plan to the cart" },
      { status: 500 },
    );
  }
  return Response.json({ cartItemId: item.id });
}
