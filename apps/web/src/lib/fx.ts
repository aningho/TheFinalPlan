/*
 * Builds the FX rate context for pricing on the user site using the
 * CurrencyProvider adapter with fx_rates read + the 24 h rate-limited RPC.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getFxRate } from "@tripbroker/db";
import type { FxRateInput } from "@tripbroker/core";
import { createCurrencyProviderFromEnv } from "@tripbroker/core/providers";

export async function getFxRateForWeb(
  supabase: SupabaseClient,
  currency: string | null | undefined,
): Promise<FxRateInput | null> {
  const code = (currency ?? "INR").toUpperCase();
  if (code === "INR") return null;
  try {
    const provider = createCurrencyProviderFromEnv(process.env, {
      read: (base, quote) => getFxRate(supabase, base, quote),
      write: async (rate) => {
        await supabase.rpc("store_fx_rate", {
          p_base: rate.base,
          p_quote: rate.quote,
          p_rate: rate.rate,
          p_fetched_at: rate.fetched_at,
        });
      },
    });
    const rate = await provider.getRate(code, "INR");
    if (!rate) return null;
    return { base: rate.base, quote: rate.quote, rate: rate.rate };
  } catch {
    return null;
  }
}
