/*
 * Google Places (New) adapter. Sends a minimal X-Goog-FieldMask, never retries
 * on 429, requests display fields only (no reviews/atmosphere fields), and
 * counts every request through the usage sink.
 */
import { z } from "zod";
import { ProviderError, type UsageSink } from "./errors";
import type { PlacePhotoResult, PlaceRecord, PlaceSearchInput, PlacesProvider } from "./places";

const PLACES_BASE = "https://places.googleapis.com/v1";

/** Cheapest field mask that still gives the fields the planner and UI need. */
export const SEARCH_FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.rating",
  "places.userRatingCount",
  "places.types",
  "places.primaryType",
  "places.businessStatus",
  "places.regularOpeningHours",
].join(",");

export const DETAILS_FIELD_MASK = SEARCH_FIELD_MASK.replaceAll("places.", "");
export const PHOTOS_FIELD_MASK = `${DETAILS_FIELD_MASK},photos`;

const googlePlaceSchema = z.object({
  id: z.string(),
  displayName: z.object({ text: z.string() }).optional(),
  formattedAddress: z.string().optional(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
  rating: z.number().optional(),
  userRatingCount: z.number().optional(),
  types: z.array(z.string()).optional(),
  primaryType: z.string().optional(),
  businessStatus: z.string().optional(),
  photos: z.array(z.object({ name: z.string() })).optional(),
  regularOpeningHours: z
    .object({
      weekdayDescriptions: z.array(z.string()).optional(),
      periods: z
        .array(
          z.object({
            open: z
              .object({ hour: z.number().optional(), minute: z.number().optional() })
              .optional(),
            close: z
              .object({ hour: z.number().optional(), minute: z.number().optional() })
              .optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});

const textSearchSchema = z.object({
  places: z.array(googlePlaceSchema).optional(),
});

type GooglePlace = z.infer<typeof googlePlaceSchema>;

function minutesOf(hour: number | undefined, minute: number | undefined): number | null {
  if (hour === undefined) return null;
  return hour * 60 + (minute ?? 0);
}

function openingWindow(place: GooglePlace): { openMinutes: number | null; closeMinutes: number | null } {
  const periods = place.regularOpeningHours?.periods ?? [];
  let openMinutes: number | null = null;
  let closeMinutes: number | null = null;
  for (const period of periods) {
    const open = minutesOf(period.open?.hour, period.open?.minute);
    if (open !== null && (openMinutes === null || open < openMinutes)) openMinutes = open;
    const close = minutesOf(period.close?.hour, period.close?.minute);
    if (close !== null && close > 0 && (closeMinutes === null || close > closeMinutes)) {
      closeMinutes = close;
    }
  }
  return { openMinutes, closeMinutes };
}

function toRecord(place: GooglePlace): PlaceRecord {
  const window = openingWindow(place);
  return {
    placeId: place.id,
    name: place.displayName?.text ?? "",
    address: place.formattedAddress ?? null,
    rating: place.rating ?? null,
    userRatingCount: place.userRatingCount ?? null,
    types: place.types ?? [],
    primaryType: place.primaryType ?? null,
    lat: place.location?.latitude ?? null,
    lng: place.location?.longitude ?? null,
    openingHours: place.regularOpeningHours?.weekdayDescriptions ?? null,
    openMinutes: window.openMinutes,
    closeMinutes: window.closeMinutes,
    businessStatus: place.businessStatus ?? null,
    photos: place.photos?.map((photo) => photo.name) ?? null,
  };
}

function statusError(status: number, body: unknown): ProviderError {
  const detail =
    body && typeof body === "object" && "error" in body
      ? ` ${JSON.stringify((body as { error: unknown }).error).slice(0, 200)}`
      : "";
  if (status === 429) {
    return new ProviderError("rate_limited", "Google Places rate limit reached.", status);
  }
  if (status === 401 || status === 403) {
    return new ProviderError("unauthorized", `Google Places rejected the API key.${detail}`, status);
  }
  if (status === 400) {
    return new ProviderError("bad_request", `Google Places rejected the request.${detail}`, status);
  }
  return new ProviderError("server_error", `Google Places is unavailable.${detail}`, status);
}

export type GooglePlacesOptions = {
  apiKey: string;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  onUsage?: UsageSink;
  timeoutMs?: number;
};

export class GooglePlacesProvider implements PlacesProvider {
  readonly name = "google_places";
  private apiKey: string;
  private fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  private onUsage?: UsageSink;
  private timeoutMs: number;

  constructor(options: GooglePlacesOptions) {
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.onUsage = options.onUsage;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  private report(meta: Record<string, unknown>): void {
    if (!this.onUsage) return;
    void this.onUsage({ provider: this.name, units: 1, meta });
  }

  async searchText(input: PlaceSearchInput): Promise<PlaceRecord[]> {
    const body: Record<string, unknown> = {
      textQuery: input.query,
      pageSize: input.maxResults ?? 20,
      languageCode: "en",
    };
    if (input.regionCode) body.regionCode = input.regionCode;

    const fieldMask = input.includePhotos ? `${SEARCH_FIELD_MASK},places.photos` : SEARCH_FIELD_MASK;

    let response: Response;
    try {
      response = await this.fetchImpl(`${PLACES_BASE}/places:searchText`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": fieldMask,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new ProviderError("network", "Could not reach Google Places.");
    }
    this.report({ endpoint: "searchText", query: input.query });

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) throw statusError(response.status, payload);

    const parsed = textSearchSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ProviderError("bad_response", "Google Places returned an unexpected shape.");
    }
    return (parsed.data.places ?? []).map(toRecord);
  }

  async getPlace(
    placeId: string,
    options: { includePhotos?: boolean } = {},
  ): Promise<PlaceRecord | null> {
    const cleanId = placeId.replace(/^places\//, "");
    let response: Response;
    try {
      response = await this.fetchImpl(`${PLACES_BASE}/places/${encodeURIComponent(cleanId)}`, {
        method: "GET",
        headers: {
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": options.includePhotos ? PHOTOS_FIELD_MASK : DETAILS_FIELD_MASK,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new ProviderError("network", "Could not reach Google Places.");
    }
    this.report({ endpoint: "getPlace", placeId: cleanId });

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (response.status === 404) return null;
    if (!response.ok) throw statusError(response.status, payload);

    const parsed = googlePlaceSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ProviderError("bad_response", "Google Places returned an unexpected shape.");
    }
    return toRecord(parsed.data);
  }

  async fetchPhoto(photoName: string, maxWidthPx = 800): Promise<PlacePhotoResult | null> {
    const cleanName = photoName.replace(/^\/+/, "");
    let response: Response;
    try {
      response = await this.fetchImpl(
        `${PLACES_BASE}/${cleanName}/media?maxWidthPx=${Math.round(maxWidthPx)}`,
        {
          method: "GET",
          headers: { "X-Goog-Api-Key": this.apiKey },
          signal: AbortSignal.timeout(this.timeoutMs),
        },
      );
    } catch {
      throw new ProviderError("network", "Could not reach Google Places photo media.");
    }
    this.report({ endpoint: "photo", photoName: cleanName });
    if (!response.ok) {
      if (response.status === 429) {
        throw new ProviderError("rate_limited", "Google Places rate limit reached.", 429);
      }
      return null;
    }
    return {
      contentType: response.headers.get("content-type") ?? "image/jpeg",
      body: await response.arrayBuffer(),
    };
  }
}
