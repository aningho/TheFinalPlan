/*
 * Weather for a published plan's days, by chosen start date. Coordinates stay
 * server-side; the WeatherProvider adapter decides forecast vs archive average
 * and the response carries the Open-Meteo attribution.
 */
import type { NextRequest } from "next/server";
import { addDays, isoDateSchema } from "@tripbroker/core";
import { createWeatherProviderFromEnv } from "@tripbroker/core/providers";
import { getPublishedPlan } from "@tripbroker/db";
import { getSupabaseServer } from "@/lib/supabase";
import { hydratePlaces } from "@/lib/hydrate";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const provider = createWeatherProviderFromEnv(process.env);
  if (!provider.enabled) return Response.json({ enabled: false });

  const { id } = await context.params;
  const startParam = request.nextUrl.searchParams.get("start");
  const parsedStart = isoDateSchema.safeParse(startParam);
  if (!parsedStart.success) {
    return Response.json({ error: "start must be YYYY-MM-DD" }, { status: 400 });
  }
  const startDate = parsedStart.data;

  const supabase = await getSupabaseServer();
  if (!supabase) return Response.json({ error: "supabase_not_configured" }, { status: 503 });

  let plan;
  try {
    plan = await getPublishedPlan(supabase, id);
  } catch {
    plan = null;
  }
  if (!plan) return Response.json({ error: "plan_not_found" }, { status: 404 });

  const dayPlaceIds = plan.days.map(
    (day) => day.items.find((item) => item.placeId)?.placeId ?? null,
  );
  const fallbackStayPlaceId = plan.hotelsStay.find((stay) => stay.placeId)?.placeId ?? null;
  const allPlaceIds = [
    ...dayPlaceIds,
    ...plan.hotelsStay.map((stay) => stay.placeId),
  ];
  const hydrated = await hydratePlaces(supabase, allPlaceIds);

  const days = await Promise.all(
    plan.days.map(async (day, index) => {
      const dateISO = addDays(startDate, day.dateOffset);
      const placeId = dayPlaceIds[index] ?? fallbackStayPlaceId;
      const place = placeId ? hydrated.get(placeId) : undefined;
      if (!place || place.lat === null || place.lng === null) {
        return { dayNumber: day.dayNumber, dateISO, forecast: null };
      }
      try {
        const forecast = await provider.forecast({
          lat: place.lat,
          lng: place.lng,
          dateISO,
        });
        return {
          dayNumber: day.dayNumber,
          dateISO,
          forecast: forecast
            ? { ...forecast, source: "live" as const }
            : null,
        };
      } catch {
        return { dayNumber: day.dayNumber, dateISO, forecast: null };
      }
    }),
  );

  return Response.json({
    enabled: true,
    attribution: provider.attribution,
    days,
  });
}
