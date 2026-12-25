/*
 * Profile API: updates the signed-in user's own profile via RLS. Passport
 * numbers are encrypted here with AES-256-GCM (PASSPORT_ENC_KEY) and never
 * returned to the browser or logged.
 */
import type { NextRequest } from "next/server";
import { z } from "zod";
import { encryptPassport, travellerSchema } from "@tripbroker/core";
import { getProfile } from "@tripbroker/db";
import { getSignedInUser, getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  fullName: z.string().max(200).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  savedTravellers: z.array(travellerSchema).max(20).optional(),
  passportNumber: z.string().max(40).optional(),
  removePassport: z.boolean().optional(),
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
    return Response.json({ error: "Invalid profile details" }, { status: 400 });
  }

  const existing = await getProfile(session.supabase, session.user.id);
  const currentPassport = (existing as { passport_number_enc?: string | null } | null)
    ?.passport_number_enc ?? null;

  const update: Record<string, unknown> = {};
  if (parsed.data.fullName !== undefined) {
    update.full_name = parsed.data.fullName?.trim() || null;
  }
  if (parsed.data.phone !== undefined) {
    update.phone = parsed.data.phone?.trim() || null;
  }
  if (parsed.data.savedTravellers !== undefined) {
    update.saved_travellers = parsed.data.savedTravellers;
  }

  if (parsed.data.removePassport) {
    update.passport_number_enc = null;
  } else if (parsed.data.passportNumber?.trim()) {
    const secret = process.env.PASSPORT_ENC_KEY?.trim();
    if (!secret) {
      return Response.json(
        { error: "Passport saving is not available: PASSPORT_ENC_KEY is not set on the server." },
        { status: 503 },
      );
    }
    try {
      update.passport_number_enc = await encryptPassport(parsed.data.passportNumber, secret);
    } catch {
      return Response.json({ error: "Could not encrypt the passport number." }, { status: 400 });
    }
  }

  if (Object.keys(update).length === 0) {
    return Response.json({ ok: true, hasPassport: Boolean(currentPassport) });
  }

  const { error } = await session.supabase
    .from("profiles")
    .update(update)
    .eq("id", session.user.id);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const hasPassport =
    "passport_number_enc" in update ? Boolean(update.passport_number_enc) : Boolean(currentPassport);
  return Response.json({ ok: true, hasPassport });
}
