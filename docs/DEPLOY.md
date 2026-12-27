# Deploy — two Vercel projects, one Supabase project

TripBroker has two Next.js apps in one pnpm monorepo, sharing one Supabase project:

- `apps/web` → user site
- `apps/admin` → owner console (service-role key + cron workers)

## Local commands

```bash
pnpm install
pnpm dev:web        # http://localhost:3000
pnpm dev:admin      # http://localhost:3001
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm test:e2e       # starts both dev servers via Playwright
```

## Supabase setup (database)

Run the SQL files in order in the Supabase SQL editor (or with the Supabase CLI):

1. `supabase/migrations/0001_init.sql` — all tables, indexes, RLS, `is_admin()` (role admin + aal2),
   `cancel_booking_request` RPC, storage bucket/policies for `vouchers`.
2. `supabase/migrations/0002_public_cache_rpcs.sql` — public read for places_cache/fx_rates plus
   the TTL-enforcing `store_place_cache` and 24 h-limited `store_fx_rate` RPCs.
3. `supabase/migrations/0003_create_booking_request_rpc.sql` — atomic `create_booking_request` RPC
   that inserts the request, its items, a timeline event, an audit row and admin email-outbox rows
   for `auth.uid()`.
4. `supabase/migrations/0004_admin_bootstrap.sql` — allows the first admin promotion from the SQL
   editor (auth.uid() null) while still blocking signed-in non-admins from changing roles.
5. `supabase/seed.sql` — one destination row, the six draft plan shells, placeholder settings
   (reviewed_at = null), and unverified supplier link templates.

Then in Supabase Auth: enable Email, set Site URL / Redirect URLs for both
app domains and localhost, and point the recovery / confirmation links at
`<web-domain>/auth/callback`. Add custom SMTP before real users arrive. TOTP MFA is part of
Supabase Auth on all projects (free) and needs no extra plan.

## Vercel project settings (for each app)

Create **two** Vercel projects from the same repository:

| Setting | `apps/web` project | `apps/admin` project |
|---|---|---|
| Root Directory | `apps/web` | `apps/admin` |
| **Include source files outside of the Root Directory in the Build Step** | **ON** | **ON** |
| Framework Preset | Next.js | Next.js |
| Install Command | `pnpm install` | `pnpm install` |
| Build Command | `pnpm --filter @tripbroker/web build` | `pnpm --filter @tripbroker/admin build` |
| Output Directory | default (`.next`) | default (`.next`) |
| Node.js Version | 22.x (or current LTS supported by Next 16) | 22.x |
| Cron Config | none | `apps/admin/vercel.json` (picked up from Root Directory) |

Both Next configs set `transpilePackages: ["@tripbroker/core", "@tripbroker/db", "@tripbroker/ui"]`
so workspace TypeScript packages compile inside each app. The pnpm lockfile lives at the repo root.

`apps/admin/vercel.json` declares two cron jobs, both protected by `CRON_SECRET`:

- `/api/cron/plan-jobs` (daily `0 2 * * *`) — ticks up to two unfinished planner jobs by one step each.
- `/api/cron/emails` (daily `0 3 * * *`) — sends due `email_outbox` rows through Resend with retries.

Vercel automatically sends `Authorization: Bearer $CRON_SECRET` on cron invocations when the
`CRON_SECRET` env var is set in the admin project; the routes also accept an `x-cron-secret`
header. Schedules are daily because **Vercel Hobby only allows cron jobs once per day**; on Pro
you can change both schedules back to `* * * * *`. On Hobby, the admin **Generate** button still
ticks planner jobs to completion immediately; queued emails can be flushed manually with
`curl -H "Authorization: Bearer <CRON_SECRET>" https://<admin-domain>/api/cron/emails`.

## Environment variable names (values set by the owner, never committed)

### `apps/web`

Browser-safe:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Server-only:

- `GOOGLE_MAPS_API_KEY`
- `ROUTES_PROVIDER` (`google` default, or `osrm`)
- `OSRM_BASE_URL`, `OSRM_PROFILE`, `OSRM_USER_AGENT`, `OSRM_TIMEOUT_MS` (optional, only with OSRM)
- `GEMINI_API_KEY`, `GROQ_API_KEY`
- `LLM_PRIMARY`, `LLM_FALLBACK`
- `GEMINI_MODEL`, `GROQ_MODEL`
- `TAVILY_API_KEY`
- `PASSPORT_ENC_KEY`
- `OPEN_METEO_API_KEY`, `OPEN_METEO_BASE_URL` (optional)
- `WEATHER_ENABLED` (`true` only after the Open-Meteo licence decision)

`apps/web` must **never** receive `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM` or
`CRON_SECRET`.

### `apps/admin`

Browser-safe:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Server-only:

- `SUPABASE_SERVICE_ROLE_KEY` (admin app + cron routes only)
- `GOOGLE_MAPS_API_KEY`
- `ROUTES_PROVIDER`, optional OSRM vars as above
- `GEMINI_API_KEY`, `GROQ_API_KEY`, `LLM_PRIMARY`, `LLM_FALLBACK`, `GEMINI_MODEL`, `GROQ_MODEL`
- `TAVILY_API_KEY`
- `RESEND_API_KEY`, `EMAIL_FROM`
- `CRON_SECRET`
- `PASSPORT_ENC_KEY`
- `OPEN_METEO_API_KEY`, `OPEN_METEO_BASE_URL` (optional)
- `WEATHER_ENABLED`
- `ADMIN_REQUIRE_MFA` (`true` default — requires TOTP aal2; set `false` only as a temporary
  development shortcut; role = admin is still required and a warning banner shows in the UI)

Per-app name lists are in `apps/web/.env.example` and `apps/admin/.env.example` (names only, no
values). `.env*.local` is gitignored.

## First deploy checklist

1. Apply the three migrations + seed to Supabase.
2. Set every env var above in the right Vercel project.
3. Create the owner user, set `profiles.role = 'admin'` in SQL, sign in at the admin project's
   `/login`, enrol TOTP at `/mfa`.
4. In Admin → Settings, review every pricing setting, TEST LINK and verify supplier templates.
5. Admin → Plans: Generate and Publish the six plans.
6. Verify emails (Resend domain + `EMAIL_FROM`) and that `CRON_SECRET` matches in Vercel.
7. Update the placeholder brand strings in `packages/core/src/config/brand.ts` (support email and
   `domainPlaceholder` used in email links) once, then redeploy both apps.

## Attributions in the UI

- Footer: "Place data from Google Maps", "Rates By Exchange Rate API", and Open-Meteo
  ("Weather data by Open-Meteo.com (CC BY 4.0)") only when weather is enabled.
- Plan page: Google attribution next to hydrated places, Exchange Rate API attribution next to
  converted prices.
