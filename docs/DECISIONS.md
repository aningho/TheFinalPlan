# Decisions — TripBroker conversion

Decisions recorded where the brief left room. Change them freely; nothing here is sacred.

## Phase 0 decisions (required by the brief)

- **Monorepo conversion.** The repo becomes a pnpm workspace: `apps/web`, `apps/admin`,
  `packages/core`, `packages/db`, `packages/ui`, `supabase/`, `docs/`, `tests/`.
- **Brand placeholder.** The product name is `TripBroker`, defined once in
  `packages/core/src/config/brand.ts`. Every visible brand string reads from it.
- **Teal/amber design replaces blue/violet.** Old sunny-poster / glass themes are removed.
  Light mode only.
- **Google Routes is the default `RoutesProvider`.** The existing OSRM client is kept as a
  switchable adapter via `ROUTES_PROVIDER=osrm`.
- **Comment style rule.** Every file gets a short plain-English header comment saying WHAT and
  WHY; non-obvious functions get a short comment. Simple lines stay uncommented.
- **Places hydration cache TTL.** Display fields for a place are cached in `places_cache` with
  `expires_at` driven by the editable setting `places_cache_ttl_hours` (seeded 24, unreviewed).
  Only `place_id` + our own derived data live on plans; display fields are hydrated on demand.

## Defaults chosen without asking (brief says: take the safest default, record it)

- **Pricing model details** (all editable in `settings`, all seeded unreviewed):
  - `hotel_nightly_estimate` is per **room per night** in INR, by mode (`normal`/`luxury`).
    Rooms = `ceil(travellers / 2)` with a minimum of 1. A shared room is the conservative
    default for a broker quoting per-person prices.
  - `intercity_transfer_cost_per_km` is per **person per km** by vehicle type, applied to the
    transfer distance. A transfer with a tagged price uses that price instead.
  - `local_transport_per_day` is per **person per day** for the whole trip duration.
  - `meal_cost_estimate` is per **person per meal** by mode and meal type.
  - `activity_default_ticket_estimate` is per **person per activity** by mode.
  - Missing item prices never become invented facts: the engine falls back to the settings
    estimate and tags the line `estimate` with a short reason.
  - Rounding happens only at the end: line values, subtotal, buffer, fee and total are each
    rounded to the nearest rupee after all exact arithmetic.
- **Quote validity** is `quote_validity_hours` (seeded 48) measured from the price snapshot
  time (`booking_requests.created_at` / cart added time).
- **Price-change alert threshold** is the setting `price_change_alert_pct` (seeded 5).
- **Admin MFA check** is implemented as a SQL helper `public.is_admin()` that requires
  `profiles.role = 'admin'` AND `auth.jwt()->>'aal' = 'aal2'`, used in restrictive RLS policies,
  plus the same check in every admin server component / action / route.
- **User cancellation** happens through a `security definer` RPC `cancel_booking_request(id)`
  that only allows the owner to cancel while `status = 'new'`. No broad user UPDATE policy on
  `booking_requests` exists.
- **Carts are signed-in only and DB-backed** (RLS owner policies). Guests can browse and price
  plans; "Add to cart" asks them to sign in and returns to the plan. This keeps user data under
  RLS with no localStorage copy of traveller/booking details.
- **Passport encryption.** AES-256-GCM via Web Crypto, key derived with SHA-256 from
  `PASSPORT_ENC_KEY`, random 12-byte IV, base64 `v1:iv:ciphertext` string. Never returned to the
  browser, never logged, never sent to an LLM.
- **Supplier links.** Placeholder substitution is strict: URL-encode every value, throw if any
  `{placeholder}` remains unfilled, and expose a template "verified" date that starts null.
  Admin "TEST LINK" builds a link with the admin's sample values before marking it verified.
- **Admin supplier link warnings.** If a template has `verified_on = null`, the request detail
  page shows an amber warning beside the "Open prefilled page" button.
- **Planner job locking.** `plan_jobs.locked_until` is claimed by an atomic UPDATE, held for
  30 seconds, released after each tick. Steps are idempotent: a step whose output already exists
  in `state` is skipped. A tick handles exactly one step and returns quickly (target < 8s).
- **Vercel cron** runs in `apps/admin` (`/api/cron/plan-jobs` and `/api/cron/emails`) and is
  protected by `CRON_SECRET` in the `x-cron-secret` header (also accepts
  `Authorization: Bearer <CRON_SECRET>`).
- **Weather** is hidden unless `WEATHER_ENABLED=true` (and `OPEN_QUESTIONS` notes the
  Open-Meteo licence issue). When enabled, attribution is shown.
- **Photos** are served through `apps/web`'s `/api/places/photo` server proxy. The places field
  mask stays on the cheapest tier that returns the fields we need; photo names are only requested
  when hydration asks for them.
- **LLM model names come from env only** (`GEMINI_MODEL`, `GROQ_MODEL`, `LLM_PRIMARY`,
  `LLM_FALLBACK`). No model id string literal exists in source code.
- **Legacy packages removed:** `@google/genai`, `leaflet`, `gsap`, `lenis`, `motion`, `zustand`.
  Gemini and Groq are called through one adapter using `fetch`, so every vendor call lives in a
  single adapter file.
- **`untitled-project/`** is an accidental nested git repo in the working copy. It is ignored
  and untouched.
- **Old docs and screenshots** for the removed WanderWise product are deleted from the working
  tree (git history keeps them). New docs replace them.
- **No full auth smoke-test against a live Supabase project** is possible without the owner's
  env values. Where live credentials are absent, the apps degrade gracefully (empty states /
  "not configured" messages) instead of crashing.
