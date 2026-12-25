/*
 * In-memory fake PlacesProvider used by unit tests and local dry runs.
 */
import type { PlaceRecord, PlaceSearchInput, PlacesProvider } from "./places";

export class FakePlacesProvider implements PlacesProvider {
  readonly name = "fake_places";
  places: PlaceRecord[];
  searchCalls: PlaceSearchInput[] = [];
  getCalls: string[] = [];

  constructor(places: PlaceRecord[]) {
    this.places = places;
  }

  async searchText(input: PlaceSearchInput): Promise<PlaceRecord[]> {
    this.searchCalls.push(input);
    const tokens = input.query.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = this.places.filter((place) => {
      const haystack = `${place.name} ${place.types.join(" ")} ${place.primaryType ?? ""}`.toLowerCase();
      return tokens.some((token) => haystack.includes(token));
    });
    const pool = matches.length > 0 ? matches : this.places;
    return pool.slice(0, input.maxResults ?? 20);
  }

  async getPlace(placeId: string): Promise<PlaceRecord | null> {
    this.getCalls.push(placeId);
    return this.places.find((place) => place.placeId === placeId) ?? null;
  }
}
