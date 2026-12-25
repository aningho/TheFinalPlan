/*
 * Service-role Supabase client. Server-only: imported only by apps/admin
 * server code and cron/worker routes, never by the user site or the browser.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "./config";

export function isServiceRoleConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(
    env.NEXT_PUBLIC_SUPABASE_URL?.trim() && env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

/** Returns a service-role client, or null when env values are missing. */
export function createServiceRoleClient(
  env: Record<string, string | undefined> = process.env,
): SupabaseClient | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const publicConfig = getSupabasePublicConfig(env);
  if (!url || !serviceKey) return null;
  void publicConfig;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
