/*
 * Admin server Supabase helpers: request-cookie user client (RLS) and the
 * service-role client used only here on the server for planner/cron work.
 */
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient, type SupabaseCookieAdapter } from "@tripbroker/db";
import { createServiceRoleClient } from "@tripbroker/db/admin";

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
        // Server components cannot set cookies; the proxy refreshes sessions.
      }
    },
  };
  return createServerSupabaseClient(adapter);
}

export function getAdminClient(): SupabaseClient | null {
  return createServiceRoleClient();
}
