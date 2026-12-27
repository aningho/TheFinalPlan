# Owner manual steps

Everything here is data or dashboard work only the owner can do. No secrets belong in this repo.

## 1. Supabase project

1. Create the Supabase project (note: free projects can pause when idle).
2. Run the SQL in order in the SQL editor:
   - `supabase/migrations/0001_init.sql`
   - `supabase/migrations/0002_public_cache_rpcs.sql`
   - `supabase/migrations/0003_create_booking_request_rpc.sql`
   - `supabase/migrations/0004_admin_bootstrap.sql`
   - `supabase/seed.sql`
3. In Authentication settings:
   - Enable Email; set Site URL and Redirect URLs for both app domains and `localhost` (for each
     app port used in development: 3000 for web, 3001 for admin).
   - Enable **MFA / TOTP** (required for every admin page and server action).
   - Add custom SMTP (e.g. Resend) before inviting real customers.
   - Email templates: rename any old app name to the brand in
     `packages/core/src/config/brand.ts`.

## 2. Create the owner account + admin role

1. Sign up (or create the user in Supabase Auth) with the owner email.
2. In the SQL editor:
   ```sql
   update public.profiles
   set role = 'admin'
   where id = '<owner-auth-user-uuid>';
   ```
3. Sign in at `<admin-domain>/login`, then complete TOTP enrolment/verification at `/mfa`.
   Supabase's TOTP MFA API is free and enabled on all projects by default (no paid plan needed).
   Every admin page checks `profiles.role = 'admin'` **and** MFA assurance level `aal2` on the
   server.

## 3. Environment values (names only — you create the values)

Use `apps/web/.env.example` and `apps/admin/.env.example` as the checklists.

- Both apps: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- Admin app only (SERVER ONLY): `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET`,
  `ADMIN_REQUIRE_MFA` (`false` only while MFA is deferred for development; default `true`)
- Server-only in both: `GOOGLE_MAPS_API_KEY`, `ROUTES_PROVIDER` (default `google`; optional
  `OSRM_BASE_URL`, `OSRM_PROFILE`, `OSRM_USER_AGENT`, `OSRM_TIMEOUT_MS` for `osrm`),
  `GEMINI_API_KEY`, `GROQ_API_KEY`, `LLM_PRIMARY`, `LLM_FALLBACK`, `GEMINI_MODEL`, `GROQ_MODEL`,
  `TAVILY_API_KEY`, `PASSPORT_ENC_KEY`, `OPEN_METEO_API_KEY` (optional),
  `OPEN_METEO_BASE_URL` (optional), `WEATHER_ENABLED` (`false` until the licence decision).
- Keep `PASSPORT_ENC_KEY` long and random; if it is lost, previously saved passport numbers cannot
  be decrypted and must be re-entered.

## 4. Review settings (required before publishing)

Admin → **Settings**:

1. Read and replace every placeholder value (safety buffer %, service fee + fee mode, quote
   validity hours, price-change alert %, room capacity, hotel/meal/local transport/transfer/activity
   estimates, transfer distance thresholds, hub counts, max activities/day, day/meal times,
   place query templates, cluster radius/min places, Places request cap, activity visit/travel
   minutes, places cache TTL).
2. Click **Mark reviewed** on **every pricing setting** (category `pricing`). The red banner and
   the server-side publish block stay until all pricing settings are reviewed. Editing a value later
   resets its review state automatically.
3. Confirm the places cache TTL against Google's current terms (see `GOOGLE_TERMS.md` and
   `OPEN_QUESTIONS.md`).

## 5. Test and verify every supplier link template

Admin → **Settings → Supplier link templates** (all seeded `verified_on = null`):

1. For each template (Booking.com, Agoda, Google Flights, Vietnam Railways, Baolau, 12Go trains &
   buses, Klook, Viator, GetYourGuide), fix the URL shape if the supplier has changed it.
2. Press **TEST LINK**, open the sample link, confirm every placeholder fills correctly.
3. Press **Mark verified today**. Unverified templates show an amber warning on request pages.

## 6. Generate and publish the six plans

Admin → **Plans**:

1. Set `GOOGLE_MAPS_API_KEY`, `GEMINI_MODEL` / `GROQ_MODEL` (and keys) first.
2. Press **Generate** for each of the six shells (6/9/15 days × Normal/Luxury). The progress bar
   drives the planner one step at a time; an interrupted job can be resumed by pressing Generate
   again or by the cron worker.
3. Open **Review / edit draft**: edit day titles/summaries, check the day timeline, hotels per
   night and transfers, and confirm the price breakdown badges make sense.
4. Press **Publish** (blocked server-side until step 4 is complete). Regenerating a published plan
   creates a new draft version — the old version stays live until the new version is published.

## 7. Vercel / hosting

1. Create two Vercel projects pointing at this repo: Root Directory `apps/web` and `apps/admin`.
2. Turn **Include source files outside of the Root Directory in the Build Step** ON for both.
3. Add each app's env vars (see `docs/DEPLOY.md`), set the build command per app, redeploy.
4. `apps/admin/vercel.json` owns the cron jobs; set `CRON_SECRET` and remember Hobby cron limits.
5. Vercel Hobby is non-commercial; move to a paid plan or another host before earning money.

## 8. Test the end-to-end flow before launch

1. **User flow**: sign up, open a published plan, pick dates + travellers, add to cart, send a
   request. Confirm the price breakdown shows source badges and quote validity.
2. **Admin flow**: Admin → Requests → open the request. Copy traveller details, press **Open
   prefilled page**, **Verify on page**, **Mark as booked** (confirmation number, actual price,
   upload voucher), **Report problem**, **Re-check prices**, **Send final itinerary**.
3. **User side**: My Requests shows the timeline, signed voucher links, and Cancel only while
   status is `new`.
4. Check `email_outbox` sends through Resend (trigger a status change or call `/api/cron/emails`
   with the `CRON_SECRET` header).
5. Check profile passport saving works with `PASSPORT_ENC_KEY` set; the admin request page shows it
   only to MFA-verified admins.
6. Weather panel stays hidden unless `WEATHER_ENABLED=true` (and a commercial Open-Meteo plan or
   another weather source is chosen).

## 9. Content and legal

- Update `packages/core/src/config/brand.ts` with the final brand name, tagline, support email and
  `domainPlaceholder` used in email links.
- Get Privacy and Terms drafts (`/privacy`, `/terms`, `/contact` — marked "DRAFT - not legal
  advice") reviewed; decide tax/invoicing and cancellation/refund policy.
- Add a second destination later in Admin → Destinations (plus its plan shells and settings rows) —
  no code changes needed.
