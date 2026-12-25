# Google Places terms — what we store, cache and show

TripBroker uses **Google Places API (New)** through one adapter
(`packages/core/src/providers/google-places.ts`). This page records how we stay inside Google's
terms and the brief's rules.

## What is stored forever (on plans)

Only `place_id` plus **our own derived data**:

- Our slot times (`start_time`, `end_time`), day/hub assignment, positions, our own notes,
  our labels (`Activity`, `Breakfast`, `Lunch`, `Dinner`, `Hotel stay`), our own cluster/hub rows
  (`hubs.centre_place_id`, hub name from destination hints/admin), and our price/estimate fields.
- No Google display name, address, rating, photo URL, or opening-hours text is written into
  `plans`, `plan_days`, `plan_items`, `hotels_stay` or `transfers`.

## What is cached (display fields)

Display fields — name, address, rating, user rating count, coordinates, opening-hours window,
photo resource names — live only in `places_cache`:

- Columns: `place_id`, `fields` (JSON), `fetched_at`, `expires_at`.
- `expires_at` is driven by the editable setting `places_cache_ttl_hours` (seeded **24**, currently
  unreviewed — see `OPEN_QUESTIONS.md` item 2).
- Both the admin runtime and the user site read fresh rows (`expires_at > now()`). Missing or
  expired rows are re-fetched through the PlacesProvider adapter ("hydration") and written back
  through the `store_place_cache` security-definer RPC, which computes `expires_at` from the
  setting (clients never choose the TTL).
- If hydration fails, the UI shows "Place details unavailable" / "Hotel details unavailable" —
  never invented data and no stale display fields beyond the TTL.

## Field masks and cost

- Search (`places:searchText`) field mask: `places.id, places.displayName, places.formattedAddress,
  places.location, places.rating, places.userRatingCount, places.types, places.primaryType,
  places.businessStatus, places.regularOpeningHours` (plus `places.photos` only when requested).
- Details (`GET places/{id}`) uses the same minimal mask; photos are only added when explicitly
  requested.
- Atmosphere/review fields are never requested (for example `reviews`, `editorialSummary`,
  `priceLevel`, `generativeSummary`).
- No retry on HTTP 429: the adapter stops and returns a provider error; the planner/tick reports it.
- Every Google Places request is counted through the usage sink into `usage_log` (admin/worker
  paths; the user-site hydration adapter is server-side and does not write usage rows because
  `usage_log` is admin-only under RLS).

## What never goes to the LLM

- Google Places display content is never placed in LLM payloads. The planner polish call receives
  only destination name, duration, mode, day numbers, hub names (our own data) and item counts.
- Web price extraction sends **Tavily snippets only** — never Google content.
- Plan item labels (`Activity`, `Breakfast`, …) are our own neutral words, so stored plan JSON can
  be sent to admin views or copied without Google display data.

## Photos

- Photos are served through the server-side proxy route:
  `GET /api/places/photo?name=places/<place>/photos/<photo>&w=800` (800 px default, 100–1600 px
  clamp). The route validates the resource name shape, calls `PlacesProvider.fetchPhoto` (which
  uses the API key server-side) and streams the bytes with a short cache header. The key never
  reaches the browser and no Google photo URL is exposed directly.

## No non-Google map

- The plan page and both apps use lists/timelines/cards only — there is no Leaflet or other
  non-Google map, so Google Places data is never displayed on a different mapping product.

## Attribution

- "Place data from Google Maps" appears where hydrated place data is shown on the plan page and is
  always present in the site footer.
- Google Maps logo assets are not bundled (text attribution is used where space is limited).

## Admin actions

- The admin request detail page shows supplier links and item details; it does not display Google
  ratings/addresses from the Places API.
