# Live vs Web vs Estimate — every value and its source tag

Every money, hours, rating, weather or link value shown or stored carries a source tag
(`packages/core/src/schemas/tags.ts`):

| Tag | Meaning | Fields | Badge |
|---|---|---|---|
| `live` | fetched from an official API | `fetched_at` | green |
| `web` | found by Tavily + LLM extraction | `source_url`, `fetched_at`, `needs_verification = true` | blue |
| `estimate` | computed from editable settings | short `reason` | amber |

Rules enforced by `tagWeb`/`tagEstimate`/`combineTags` and covered by tests:

- A `web` value **never** becomes `live`: `isLiveTagged(web)` is false and `combineTags` picks the
  weakest source (`estimate` > `web` > `live`).
- Every `web` value carries a `source_url` and `needs_verification = true`; every `estimate` value
  carries a non-empty `reason`.
- The UI renders `SourceBadge` from the tag's own `source` with a tooltip explaining what it means.
- A price breakdown total is only `live` when every contributing line is `live`; because the
  safety buffer and service fee are always computed from settings, quote totals are normally
  `estimate`.

## Value-by-value table

| Value | Source tag | Where it lives | Why / how it is refreshed |
|---|---|---|---|
| Hotel nightly price | `estimate` by default; `web` when present | `hotels_stay.nightly_price` + source columns; fallback in `pricing/price-itinerary.ts` | The planner stores `null` and the pricing engine computes rooms × nights × `hotel_nightly_estimate[mode]` (an `estimate` with reason). A web-tagged nightly price (from Tavily + LLM extraction) is used when present; the admin records the real price after opening the supplier page (`Verify on page`) and actual booking prices on `booking_request_items`. |
| Meal cost | `estimate` | settings `meal_cost_estimate[mode][mealType]` | Per person per meal, by mode; missing meal type uses the lunch estimate with an explicit reason. Item-level web prices would override when present. |
| Activity / ticket price | `estimate` by default; `web` when present | `plan_items.price` + source columns; fallback `activity_default_ticket_estimate[mode]` | Planner leaves prices `null`; estimates come from the setting. Web extraction is supported and stored as `web` + `needs_verification` if present. |
| Local transport | `estimate` | settings `local_transport_per_day[mode]` | Per person per day × trip duration. Always an estimate from settings. |
| Inter-city transfer price | `web` (first two legs) or `estimate` | `transfers.price` + source columns; fallback `intercity_transfer_cost_per_km[mode]` | One Tavily search + LLM extraction per leg (capped at the first two transfers per plan, no currency conversion by the LLM). Extracted amount keeps its original currency and is converted to INR by the pricing engine using the FX rate. If nothing is found, `distanceKm × per-km setting` is tagged `estimate` with a reason. |
| Inter-city travel time / distance | `live` where routing succeeds, `estimate` fallback | `transfers.duration_minutes`, `transfers.distance_km`, planner route matrix | Google Routes `computeRouteMatrix` (default) or OSRM (`ROUTES_PROVIDER=osrm`). Null matrix cells or provider failure fall back to a haversine estimate; the matrix records `live`/`mixed`/`estimate`. |
| FX rate (foreign currency → INR) | `live` (refreshed ≤ once/24 h) or last stored rate | `fx_rates` table; RPC `store_fx_rate` | `open.er-api.com` v6 latest. Served from the DB for 24 h; on 429/network failure the last stored rate is used. Attribution "Rates By Exchange Rate API" appears near converted prices and in the footer. |
| Weather | `live` | computed on request, not stored | Open-Meteo forecast for dates within 16 days, otherwise an average of the same calendar day from the archive over the last 5 years (labelled "5-year average"). Hidden unless `WEATHER_ENABLED=true`; attribution "Weather data by Open-Meteo.com (CC BY 4.0)" shown where used. |
| Place display fields (name, address, rating, hours) | `live` | `places_cache` (with `expires_at`), hydrated on demand | Google Places (New) adapter. Plans store only `place_id` plus our own labels/times/notes; display fields are fetched when needed and cached for `places_cache_ttl_hours` (seeded 24, unreviewed). Attribution "Place data from Google Maps". See `GOOGLE_TERMS.md`. |
| Pricing settings (buffer, fee, estimates, thresholds, TTL, hub counts, times) | editable data, all seeded unreviewed | `settings` table | Not computed by the LLM. Every pricing setting must be marked reviewed before publishing; editing a value resets `reviewed_at`. |
| Safety buffer | `estimate` | pricing engine | `safety_buffer_pct` % of the exact subtotal, rounded once at the end. |
| Service fee | `estimate` | pricing engine | `service_fee_inr` × travellers (`per_person`) or once (`per_booking`). |
| Quote validity | editable data | `quote_validity_hours` setting | `valid_until = computed_at + quote_validity_hours`; shown on plan detail and stored in booking snapshots. |
| Plan day titles and summaries | LLM text or template text | `plans.itinerary` / `plan_days` | One LLM polish call per plan; Zod-validated with one retry and provider fallback; deterministic template titles/summaries when the LLM is unavailable. The LLM never computes money, distances or dates. |
| Supplier links | data-built, not tagged | `supplier_link_templates` | Built from editable templates with strict placeholder filling; `verified_on` is null until the admin TEST LINKs and marks each template. See `SUPPLIER_LINKS.md`. |
| Real booked price / confirmation / voucher | admin-entered facts | `booking_request_items`, `vouchers` | Typed in by the admin from the supplier page; recorded with `actual_price`, `confirmation_number`, `booked_at` and an uploaded voucher file. |
| Request total snapshot | frozen at request time | `booking_requests.snapshot`, `total_inr` | `priceItinerary` output captured when the customer sends the request. Later plan/setting changes never alter it; re-checking prices only shows/queues an alert. |

## Where badges appear

- Plan detail: every budget line, subtotal, buffer, fee, total, item prices, hotel nightly prices,
  transfer prices and weather days.
- Cart and request pages: price-changed comparisons and the frozen breakdown.
- Admin plan review: the full price breakdown with badges.
- Source tooltips explain live / web / estimate and show `source_url` or `reason`.
