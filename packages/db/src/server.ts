/*
 * Server-side Supabase client for cookie-based user sessions. Each app passes
 * its own cookie adapter so the package stays free of framework imports.
 */
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "./config";

export type CookieToSet = { name: string; value: string; options?: Record<string, unknown> };

export type SupabaseCookieAdapter = {
  getAll(): Array<{ name: string; value: string }> | Promise<Array<{ name: string; value: string }>>;
  setAll(cookies: CookieToSet[]): void | Promise<void>;
};

/** Creates a server client bound to the request cookies (anon key only). */
export async function createServerSupabaseClient(
  cookies: SupabaseCookieAdapter,
): Promise<SupabaseClient | null> {
  const config = getSupabasePublicConfig();
  if (!config) return null;

  return createServerClient(config.url, config.key, {
    cookies: {
      async getAll() {
        return await cookies.getAll();
      },
      async setAll(cookiesToSet) {
        await cookies.setAll(cookiesToSet);
      },
    },
  });
}
