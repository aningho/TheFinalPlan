# Audit — final combined change request

Recorded before any code changes on branch `final-changes`.

## Starting state

- `npm run build`: passes.
- `npm run lint`: passes with no warnings.
- `npm test`: 6 files, 28 tests, all passing.
- Local storage keys and UI copy still use **WanderWise**.
- Theme is monochrome black/white. Dark mode is already removed.

## Feature audit

| Feature | Status | Notes / work needed |
|---|---|---|
| Rename to WanderWise | Missing | `package.json`, `APP_NAME`, UI copy, prompts, docs, localStorage keys and event names all use WanderWise. Needs a client-only migration of old keys. |
| Blue / lavender / violet theme | Missing | `app/globals.css`, Tailwind shadow tokens, background blobs, hero colors, map filter and budget chart are monochrome. |
| Dark mode removed | Already done | No theme provider, toggle, `dark:` classes or `prefers-color-scheme` in source. Keep it that way. |
| Separate Home / Planner pages | Missing | `/` renders `Hero + PlannerForm + FeatureStrip`; there is no `/planner` route and nav links to `/#planner`. |
| Simple Mode 3-column layout | Already done | Unique-trip card is the third desktop column, uses `h-full`/`flex-1`, and helper notes use `mt-auto`. Verify only. |
| Supabase auth | Partly there | `@supabase/ssr` clients, callback route, session refresh and login form exist. Login and signup share tabs on `/login`; `/signup` is missing. Password show/hide and signup confirm-password are missing. |
| Trips storage | Partly there | `lib/trips` already switches between Supabase and guest storage, with RLS schema, import dialog, rename/duplicate/delete and auto-save. Guests still save new trips to localStorage and are offered a “keep on this device” option. `/trips` redirects signed-out users instead of explaining. Needs sessionStorage guest plans and the sign-in save dialog. |
| Tavily enrichment | Missing | Tavily is used only for base plan/discovery/safety research. No hotel/transport/food schemas, endpoints, domain allow-lists or UI. |

## Decisions taken from this audit

- Skip dark-mode removal (already complete) and Simple Mode reconstruction (already complete).
- Reuse the existing Supabase auth and trips infrastructure instead of rebuilding it.
- Keep the existing base plan generation untouched; enrichment is additive.
