/*
 * Supabase email-link callback: exchanges the auth code for a cookie session
 * and redirects to a validated same-site next path.
 */
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { safeNextPath } from "@tripbroker/core";
import { getSupabaseServer } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNextPath(url.searchParams.get("next"), "/");
  const supabase = await getSupabaseServer();

  if (code && supabase) {
    try {
      await supabase.auth.exchangeCodeForSession(code);
    } catch {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }
  return NextResponse.redirect(new URL(next, request.url));
}
