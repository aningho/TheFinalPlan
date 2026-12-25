/*
 * Hydrates Google Places display fields for place ids on demand: reads fresh
 * places_cache rows (TTL from settings), re-fetches missing/expired records
 * through the PlacesProvider adapter, and caches the result via the
 * security-definer RPC. Only place_id and our own data live on plans.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createPlacesProviderFromEnv, type PlaceRecord } from "@tripbroker/core/providers";

export type HydratedPlace = {
  placeId: string;
  name: string;
  address: string | null;
  rating: number | null;
  userRatingCount: number | null;
  openMinutes: number | null;
  closeMinutes: number | null;
  photos: string[] | null;
  lat: number | null;
  lng: number | null;
};

export const GOOGLE_PLACES_ATTRIBUTION = "Place data from Google Maps";

function isPlaceRecord(value: unknown): value is PlaceRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.placeId === "string" && typeof record.name === "string";
}

function toHydrated(record: PlaceRecord): HydratedPlace {
  return {
    placeId: record.placeId,
    name: record.name,
    address: record.address,
    rating: record.rating,
    userRatingCount: record.userRatingCount,
    openMinutes: record.openMinutes,
    closeMinutes: record.closeMinutes,
    photos: record.photos,
    lat: record.lat,
    lng: record.lng,
  };
}

export async function hydratePlaces(
  supabase: SupabaseClient,
  rawPlaceIds: Array<string | null | undefined>,
): Promise<Map<string, HydratedPlace>> {
  const ids = [...new Set(rawPlaceIds.filter((id): id is string => Boolean(id)))];
  const map = new Map<string, HydratedPlace>();
  if (ids.length === 0) return map;

  const { data } = await supabase
    .from("places_cache")
    .select("place_id, fields, expires_at")
    .in("place_id", ids);
  const nowISO = new Date().toISOString();
  const rows = (data ?? []) as Array<{ place_id: string; fields: unknown; expires_at: string }>;
  const missing: string[] = [];

  for (const id of ids) {
    const row = rows.find((entry) => entry.place_id === id);
    if (row && row.expires_at > nowISO && isPlaceRecord(row.fields)) {
      map.set(id, toHydrated(row.fields));
    } else {
      missing.push(id);
    }
  }

  const provider = createPlacesProviderFromEnv(process.env);
  if (provider && missing.length > 0) {
    for (const id of missing.slice(0, 25)) {
      try {
        const record = await provider.getPlace(id);
        if (!record) continue;
        map.set(id, toHydrated(record));
        try {
          await supabase.rpc("store_place_cache", { p_place_id: id, p_fields: record });
        } catch {
          // Cache write is best-effort; display still works for this request.
        }
      } catch {
        // A single failed hydration never breaks the page.
      }
    }
  }

  return map;
}
