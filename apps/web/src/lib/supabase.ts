/*
 * User-site Supabase server client (cookie session, anon key only) and auth
 * helpers. The service-role key is never referenced anywhere in apps/web.
 */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient, type SupabaseCookieAdapter } from "@tripbroker/db";

export async function getSupabaseServer(): Promise<SupabaseClient | null> {
  const cookieStore = await cookies();
  const adapter: SupabaseCookieAdapter = {
    async getAll() {
      return cookieStore.getAll().map((cookie) => ({ name: cookie.name, value: cookie.value }));
    },
    async setAll(list) {
      try {
        for (const cookie of list) {
          cookieStore.set(cookie.name, cookie.value, cookie.options as never);
        }
      } catch {
        // Server components cannot write cookies; the proxy refreshes the session.
      }
    },
  };
  return createServerSupabaseClient(adapter);
}

export type WebUser = { id: string; email: string | null };

export async function getSignedInUser(): Promise<{
  supabase: SupabaseClient;
  user: WebUser;
} | null> {
  const supabase = await getSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  return { supabase, user: { id: data.user.id, email: data.user.email ?? null } };
}

/** Server-page guard: redirects to /login?next=... when not signed in. */
export async function requireUserPage(nextPath: string) {
  const session = await getSignedInUser();
  if (!session) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return session;
}
