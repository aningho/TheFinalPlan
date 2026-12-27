# Decisions — TripBroker conversion

Decisions recorded where the brief left room. Change them freely; nothing here is sacred.

## Phase 0 decisions (required by the brief)

- **Monorepo conversion.** The repo becomes a pnpm workspace: `apps/web`, `apps/admin`,
  `packages/core`, `packages/db`, `packages/ui`, `supabase/`, `docs/`, `tests/`.
- **Brand placeholder.** The product name is `TripBroker`, defined once in
  `packages/core/src/config/brand.ts`. Every visible brand string reads from it.
- **Teal/amber design replaces blue/violet.** Old sunny-poster / glass themes are removed.
  Light mode only. Luxury mode uses navy + gold (`--color-navy` / `--color-gold`).
- **Google Routes is the default `RoutesProvider`.** The OSRM table client is kept as a
  switchable adapter via `ROUTES_PROVIDER=osrm`.
- **Comment style rule.** Every file gets a short plain-English header comment saying WHAT and
  WHY; non-obvious functions get a short comment. Simple lines stay uncommented.
- **Places hydration cache TTL.** Display fields for a place are cached in `places_cache` with
  `expires_at` driven by the editable setting `places_cache_ttl_hours` (seeded 24, unreviewed).
  Only `place_id` + our own derived data live on plans; display fields are hydrated on demand.

## Defaults chosen without asking

- **Pricing model details** (all editable in `settings`, all seeded unreviewed):
  - `hotel_nightly_estimate` is per **room per night** in INR, by mode (`normal`/`luxury`).
    Rooms = `ceil(travellers / room_capacity)` with a minimum of 1 (`room_capacity` seeded 2).
  - `intercity_transfer_cost_per_km` is per **person per km** by vehicle type, applied to the
    transfer distance. A transfer with a tagged price uses that price per person instead.
  - `local_transport_per_day` is per **person per day** for the whole trip duration.
  - `meal_cost_estimate` is per **person per meal** by mode and meal type.
  - `activity_default_ticket_estimate` is per **person per activity** by mode.
  - Bresenham-free rounding: all arithmetic exact, then every returned line/subtotal/buffer/fee/total
    rounded once at the end (Math.round). Because line rounding and total rounding can differ by
    one rupee, the total is `round(exactTotal)`.
  - Missing item prices never become invented facts: the engine falls back to the settings
    estimate and tags the line `estimate` with a reason. If the setting itself is missing,
    pricing throws a clear error instead of guessing.
  - Aggregate source rule: weakest source wins — estimate > web > live. Web tags always require
    `source_url` + `needs_verification`; estimate tags always require a reason.
- **Quote validity** is `quote_validity_hours` (seeded 48); `attachQuoteValidity` adds
  `computed_at` / `valid_until` outside the pure engine so `priceItinerary` stays deterministic.
- **Price-change alert threshold** is `price_change_alert_pct` (seeded 5); admin re-check queues
  an email to the admin when the change exceeds it.
- **Admin MFA check** is SQL `public.is_admin()` requiring `profiles.role = 'admin'` AND
  `auth.jwt()->>'aal' = 'aal2'`. The same predicate is checked on the server by the admin layout,
  every server action, every admin API route, and every route handler guard.
- **RLS design.** Admin-only tables have restrictive policies; tables readable publicly
  (`destinations`, `hubs`, `price_refs`, published plans and children, public settings, `fx_rates`,
  fresh `places_cache` rows) keep their restrictive policies on writes only. Users read/insert
  their own carts, cart items, profile and booking requests; users cannot update `booking_requests`
  directly (cancellation goes through the `cancel_booking_request` RPC, only while `status='new'`).
- **User-site cache writes without the service role.** The web app has no service-role key.
  It reads `places_cache` / `fx_rates` publicly and writes through two security-definer RPCs:
  `store_place_cache` (TTL computed from the setting, never from the client) and `store_fx_rate`
  (refuses to overwrite a rate fresher than 24 h). Both are in migration `0002`.
- **Atomic request creation.** Migration `0003` adds `create_booking_request(...)`: scoped to
  `auth.uid()`, inserts the request + booking items + timeline event + audit row, queues admin
  new-request emails from `auth.users` into `email_outbox`, and deletes the cart item — all in one
  transaction without exposing the service role to the web app.
- **Carts are signed-in only and DB-backed** (RLS owner policies). Guests can browse and price
  plans; "Add to cart" returns 401 and redirects them to `/login?next=/plans/<id>`.
- **Passport encryption.** AES-256-GCM via Web Crypto, key derived with SHA-256 from
  `PASSPORT_ENC_KEY`, random 12-byte IV, base64 `v1:iv:cipher`. Encrypted on the server; never
  returned to the browser, never logged, never sent to an LLM. Admin request detail decrypts it for
  MFA-verified admins only.
- **Supplier links.** Strict placeholder substitution (URL-encode, throw on any missing value or
  leftover braces, https only). Seed URL shapes are best-known placeholders with `verified_on =
  null`; admin TEST LINK builds a sample URL, and the server re-validates before marking verified.
- **Planner job locking & idempotency.** `plan_jobs.locked_until` claimed atomically for 30 s;
  each tick runs one step; steps skip without vendor calls when their output already exists in
  `state`; failures mark the job `failed` and the admin can retry (`{ retry: true }`).
- **Planner LLM usage.** One logical polish call per plan (day titles + summaries only); Zod
  validated, one invalid-output retry, provider fallback, then deterministic template text.
  Transfer web-price extraction is capped at the first two legs per plan to stay inside the tick
  time budget and keep LLM calls minimal. Hotel/activity prices are left `null` in the draft and
  priced by the settings estimate (web extraction is supported if a tagged price exists); the
  admin records real prices on the request.
- **Planner hub naming.** Hubs are clustered purely from coordinates; hub names come from
  `destinations.default_hubs_hint` (DB data) or a neutral `Hub N` label — no city list in code.
  Admin can edit destinations/hubs rows.
- **Planner stores only own labels** (`Activity`, `Breakfast`, `Lunch`, `Dinner`, `Hotel stay`) on
  plan items; Google display fields are hydrated at read time from `places_cache` (TTL enforced).
- **Planner distance for transfer mode choice** uses haversine × 1.3 rounded to 0.1 km; travel
  duration comes from the Routes matrix when available.
- **Bookings/items.** Booking items are seeded from hotels, transfers and activities; meals are
  included in the price estimate but not booked separately. Car transfers use the `buses` supplier
  template category.
- **Notifications.** Only `email_outbox` rows are inserted by request handlers/actions; the
  `/api/cron/emails` worker sends via Resend with retries (max 5 attempts, growing backoff) and
  marks rows sent/failed. Status changes queue user emails; final itinerary queues a user email;
  price-change alerts queue an email to the admin; new requests queue admin emails inside the RPC.
- **Vercel cron** lives in `apps/admin/vercel.json` (`/api/cron/plan-jobs`, `/api/cron/emails`),
  protected by `CRON_SECRET` via `x-cron-secret` or `Authorization: Bearer`.
- **Weather** is hidden unless `WEATHER_ENABLED=true`; `OPEN_QUESTIONS` notes the Open-Meteo
  licence issue. When enabled, forecast for ≤16 days ahead and 5-year archive average beyond that.
- **Photos** served through `apps/web/src/app/api/places/photo` server proxy; the Places field mask
  stays minimal and only requests photos when asked.
- **LLM model names come from env only** (`GEMINI_MODEL`, `GROQ_MODEL`, `LLM_PRIMARY`,
  `LLM_FALLBACK`). No model id literal exists in source. Gemini and Groq are called via `fetch`
  inside their adapters (no vendor SDK).
- **Legacy packages removed:** `@google/genai`, `leaflet`, `gsap`, `lenis`, `motion`, `zustand`
  and all old WanderWise modules/routes/docs/screenshots.
- **`untitled-project/`** is an accidental nested git repo in the working copy; it is gitignored and
  untouched.
- **Brand email links** use `BRAND.domainPlaceholder` (`tripbroker.example`) until the owner edits
  `brand.ts` once with real domains.
- **Hero/copy** contains no destination data; all destination names come from the DB (`destinations`).

- **Temporary MFA-off mode (owner request).** `apps/admin` reads `ADMIN_REQUIRE_MFA` (default
  `true`). When set to `false`, the server admin gate still requires `profiles.role = 'admin'`
  but does not require `aal2`; the admin layout shows an amber warning banner on every page and
  the default remains strict. Database RLS policies (`is_admin()`) still require `aal2` — the
  admin app's server-side operations use the service-role client, so nothing else was weakened.
  The owner plans to enrol TOTP when ready; switching the flag back to `true` restores MFA.

## Known limits / things to review

1. Live Google Routes / Places / Gemini / Groq / Tavily / Resend requests were not exercised with
   real keys here; adapters follow each vendor's documented current shapes and are covered by
   mocked unit tests. Run the owner checklist with real keys before publishing plans.
2. The seeded supplier URL shapes are unverified by design; TEST LINK each one.
3. A full browser E2E flow needs a live Supabase project and admin credentials; the Playwright
   flow specs skip themselves unless `E2E_LIVE=true` and the related env vars are set. The
   unauthenticated admin gate + public home smoke specs always run.
4. On Vercel Hobby, cron frequency is limited; the admin Generate button ticks jobs to completion,
   and the owner can invoke `/api/cron/emails` / `/api/cron/plan-jobs` with `CRON_SECRET` manually.
5. The booking-request admin **Re-check prices** action compares against the request's frozen
   snapshot and only updates `price_checked_at` + events/alert; it never rewrites the customer's
   snapshot or total.
