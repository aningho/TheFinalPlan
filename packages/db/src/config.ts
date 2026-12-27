/*
 * Reads the browser-safe Supabase configuration from environment variables.
 * Returns null when the project is not configured so callers can degrade.
 *
 * IMPORTANT: the no-argument branch must use literal `process.env.NEXT_PUBLIC_*`
 * member expressions so Next.js inlines them into browser bundles. Reading them
 * through a function parameter would leave the browser client unconfigured.
 */
export type SupabasePublicConfig = { url: string; key: string };

export function getSupabasePublicConfig(
  env?: Record<string, string | undefined>,
): SupabasePublicConfig | null {
  const url = (
    env ? env.NEXT_PUBLIC_SUPABASE_URL : process.env.NEXT_PUBLIC_SUPABASE_URL
  )?.trim();
  const key = (
    env
      ? (env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
      : (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  )?.trim();
  if (!url || !key) return null;
  return { url, key };
}
