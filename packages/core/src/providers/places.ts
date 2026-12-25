/*
 * PlacesProvider interface. Implementations return Google Places data; callers
 * must store only place_id plus their own derived data and cache display fields
 * in places_cache (hydrated on demand).
 */
export type PlaceRecord = {
  placeId: string;
  name: string;
  address: string | null;
  rating: number | null;
  userRatingCount: number | null;
  types: string[];
  primaryType: string | null;
  lat: number | null;
  lng: number | null;
  openingHours: string[] | null;
  openMinutes: number | null;
  closeMinutes: number | null;
  businessStatus: string | null;
  photos: string[] | null;
};

export type PlaceSearchInput = {
  query: string;
  regionCode?: string;
  maxResults?: number;
  includePhotos?: boolean;
};

export type PlacePhotoResult = {
  contentType: string;
  body: ArrayBuffer;
};

export interface PlacesProvider {
  readonly name: string;
  searchText(input: PlaceSearchInput): Promise<PlaceRecord[]>;
  getPlace(placeId: string, options?: { includePhotos?: boolean }): Promise<PlaceRecord | null>;
  fetchPhoto?(photoName: string, maxWidthPx?: number): Promise<PlacePhotoResult | null>;
}
