# Open questions — owner decisions needed

These are NOT decided by the code. Each one needs the owner's attention before production.

1. **Open-Meteo free tier is non-commercial.** The owner must buy a commercial plan (and set
   `OPEN_METEO_API_KEY` / `OPEN_METEO_BASE_URL`) or choose another weather source before
   showing weather to customers. Until then `WEATHER_ENABLED=false` hides the weather panel.
2. **Google Places caching duration.** Confirm the current allowed cache duration in the
   Google Maps Platform Terms; the seeded `places_cache_ttl_hours = 24` is a guess until the
   owner checks the current terms and marks the setting reviewed.
3. **Vercel Hobby is for non-commercial use.** A paid plan or another host is needed once this
   earns money. Cron frequency also differs by plan (Hobby crons are much less frequent), so
   planner jobs and the email outbox may need manual ticking on Hobby.
4. **Free Supabase projects can pause when idle.** The admin and user sites will error until
   the project resumes. A paid Supabase plan or keep-alive strategy is an owner decision.
5. **Supplier link URL formats change.** Every seeded template has `verified_on = null`. Each
   must be TEST LINKED and verified from the admin Settings page before use; best-known shapes
   were seeded without claiming they are current.
6. **Tax and legal rules.** Selling tours from India, invoicing/GST, and a cancellation/refund
   policy need a professional's advice. The Draft Privacy/Terms pages are marked
   "DRAFT - not legal advice".
7. **Public OSRM demo server is for light use only.** Google Routes stays the default
   (`ROUTES_PROVIDER=google`); OSRM is a switchable adapter and should point at a self-hosted
   or paid OSRM-compatible server for real traffic.
8. **Live verification of Google Routes / Places / Groq / Resend shapes.** No live keys were
   available while building. Request/response handling follows each vendor's documented
   current API shapes and is covered by mocked unit tests; run the owner checklist with real
   keys before publishing plans.
9. **Migrations must be applied in order** (`0001` → `0002` → `0003`) before `seed.sql`. The
   public-cache RPCs and the atomic `create_booking_request` RPC are required for the user site
   to cache Places/FX data and create requests without a service-role key.
10. **E2E credentials.** The Playwright user/admin flow specs require a live Supabase project
   with email confirmation off (or confirmed users), a published plan, and an admin with TOTP
   already enrolled plus `E2E_LIVE`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` and
   `E2E_ADMIN_TOTP_SECRET`. Without them those specs skip; the admin-gate and home smoke specs
   always run.
11. **Passport key rotation.** `PASSPORT_ENC_KEY` has no rotation flow yet; losing or changing the
   key makes previously saved passport numbers unreadable (admin page then shows "Not available").
12. **Brand placeholders.** `BRAND.supportEmail` and `BRAND.domainPlaceholder` are placeholders in
   `packages/core/src/config/brand.ts`; update them once with the real support address and domain.
13. **MFA is temporarily disabled for development.** The owner set `ADMIN_REQUIRE_MFA=false` in the
   admin app for now. TOTP MFA is free on Supabase Auth; before production or sharing the admin
   account, set `ADMIN_REQUIRE_MFA=true`, enrol TOTP at `/mfa`, and confirm `/mfa` is enforced.
   While the flag is false, anyone with the admin password has full admin access.
