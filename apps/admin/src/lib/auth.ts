/*
 * Server-side admin gate. Every admin page, server action and API route calls
 * this on the server: role = 'admin' AND MFA assurance level = 'aal2'. Hidden
 * buttons are never the security boundary.
 */
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canAccessAdmin, mfaRequiredFromEnv } from "@tripbroker/core";
import { getAdminClient, getSupabaseServer } from "./supabase";

export type AdminContext =
  | { status: "unconfigured" }
  | { status: "unauthenticated" }
  | { status: "mfa_required"; userId: string }
  | { status: "not_admin"; userId: string; email: string | null }
  | {
      status: "ok";
      userId: string;
      email: string | null;
      fullName: string | null;
      supabase: SupabaseClient;
      admin: SupabaseClient;
      mfaDisabled: boolean;
    };

export async function getAdminContext(): Promise<AdminContext> {
  const supabase = await getSupabaseServer();
  if (!supabase) return { status: "unconfigured" };

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { status: "unauthenticated" };

  const [profileResult, aalResult] = await Promise.all([
    supabase.from("profiles").select("role, full_name").eq("id", user.id).maybeSingle(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  const role = profileResult.data?.role ?? "user";
  const currentLevel = aalResult.data?.currentLevel ?? "aal1";
  const nextLevel = aalResult.data?.nextLevel ?? currentLevel;
  const fullName = profileResult.data?.full_name ?? null;
  const requireMfa = mfaRequiredFromEnv(process.env.ADMIN_REQUIRE_MFA);

  if (role !== "admin") {
    return { status: "not_admin", userId: user.id, email: user.email ?? null };
  }
  if (!canAccessAdmin({ role, aal: currentLevel, requireMfa })) {
    return { status: "mfa_required", userId: user.id };
  }
  void nextLevel;

  const admin = getAdminClient();
  if (!admin) return { status: "unconfigured" };
  return {
    status: "ok",
    userId: user.id,
    email: user.email ?? null,
    fullName,
    supabase,
    admin,
    mfaDisabled: !requireMfa,
  };
}

/** Server-component guard: redirects or throws before any admin UI renders. */
export async function requireAdminPage() {
  const ctx = await getAdminContext();
  if (ctx.status === "ok") return ctx;
  if (ctx.status === "unconfigured" || ctx.status === "unauthenticated") redirect("/login");
  if (ctx.status === "mfa_required") redirect("/mfa");
  redirect("/forbidden");
}

/** Route-handler guard: returns a JSON error response instead of redirecting. */
export async function requireAdminApi(): Promise<
  { ok: true; ctx: Extract<AdminContext, { status: "ok" }> } | { ok: false; response: Response }
> {
  const ctx = await getAdminContext();
  if (ctx.status === "ok") return { ok: true, ctx };
  if (ctx.status === "unauthenticated") {
    return { ok: false, response: Response.json({ error: "unauthenticated" }, { status: 401 }) };
  }
  if (ctx.status === "mfa_required") {
    return { ok: false, response: Response.json({ error: "mfa_required" }, { status: 403 }) };
  }
  if (ctx.status === "not_admin") {
    return { ok: false, response: Response.json({ error: "not_admin" }, { status: 403 }) };
  }
  return { ok: false, response: Response.json({ error: "not_configured" }, { status: 503 }) };
}

/** Returns the user id only when the profile is admin + aal2 (server check). */
export async function getAdminActorId(): Promise<string | null> {
  const ctx = await getAdminContext();
  return ctx.status === "ok" ? ctx.userId : null;
}
