/*
 * Reads the browser-safe Supabase configuration from environment variables.
 * Returns null when the project is not configured so callers can degrade.
 */
export type SupabasePublicConfig = { url: string; key: string };

export function getSupabasePublicConfig(
  env: Record<string, string | undefined> = process.env,
): SupabasePublicConfig | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  )?.trim();
  if (!url || !key) return null;
  return { url, key };
}
