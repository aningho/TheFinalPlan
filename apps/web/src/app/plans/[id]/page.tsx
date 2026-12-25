/*
 * Plan detail page: loads a published plan (RLS), public settings, FX rate and
 * hydrated place display fields, then hands off to the interactive client.
 */
import { notFound } from "next/navigation";
import type { FxRateInput, SettingsMap } from "@tripbroker/core";
import { getPublishedPlan, getSettingsMap } from "@tripbroker/db";
import { Alert } from "@tripbroker/ui";
import { getSupabaseServer } from "@/lib/supabase";
import { getFxRateForWeb } from "@/lib/fx";
import { GOOGLE_PLACES_ATTRIBUTION, hydratePlaces, type HydratedPlace } from "@/lib/hydrate";
import { PlanDetailClient } from "@/components/PlanDetailClient";

export const dynamic = "force-dynamic";

export default async function PlanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await getSupabaseServer();
  if (!supabase) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-12">
        <Alert tone="warning">
          Supabase is not configured for the user site yet, so plans cannot be loaded.
        </Alert>
      </main>
    );
  }

  let plan;
  try {
    plan = await getPublishedPlan(supabase, id);
  } catch {
    plan = null;
  }
  if (!plan) notFound();

  let settings: SettingsMap = {};
  try {
    settings = await getSettingsMap(supabase, { publicOnly: true });
  } catch {
    settings = {};
  }

  const fxRate: FxRateInput | null = await getFxRateForWeb(supabase, plan.currency);

  const placeIds = [
    ...plan.days.flatMap((day) => day.items.map((item) => item.placeId)),
    ...plan.hotelsStay.map((stay) => stay.placeId),
  ];
  const hydratedMap = await hydratePlaces(supabase, placeIds);
  // Strip server-only coordinates before passing hydrated fields to the browser.
  const hydrated: Record<string, HydratedPlace> = {};
  for (const [placeId, place] of hydratedMap.entries()) {
    hydrated[placeId] = { ...place, lat: null, lng: null };
  }

  const weatherEnabled = (process.env.WEATHER_ENABLED ?? "").trim().toLowerCase() === "true";
  const serverNow = new Date().toISOString();

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <PlanDetailClient
        plan={plan}
        settings={settings}
        fxRate={fxRate}
        hydrated={hydrated}
        attribution={GOOGLE_PLACES_ATTRIBUTION}
        weatherEnabled={weatherEnabled}
        serverNow={serverNow}
      />
    </main>
  );
}
