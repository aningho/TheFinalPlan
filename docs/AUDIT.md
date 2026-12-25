# Audit — existing WanderWise repo before the TripBroker conversion

Branch: `tripbroker-conversion` (created from `route-optimizer` with the previous
uncommitted work preserved as the baseline commit).

Verdicts: **KEEP-AS-ADAPTER** (logic survives behind a provider interface),
**REUSE-ALGORITHM** (pure logic moved into `packages/core`),
**REMOVE** (product no longer needs it; git history keeps it).

## Existing modules

| Module / path | What it did | Verdict |
|---|---|---|
| `lib/ai/gemini.ts` | Gemini SDK wrapper, structured JSON generation | KEEP-AS-ADAPTER (becomes `GeminiLlmProvider` behind `LlmProvider`) |
| `lib/llm/*` (gateway, quota, cache, queue, budget, stores) | Rate-limited, cached, multi-model Gemini gateway | REUSE-ALGORITHM (the fallback-chain idea and Zod validation move into the new `LlmGateway`; per-model quota tables are not needed for brokered plans) |
| `lib/config/llm-models.ts` | Hardcoded model chain + limits | REMOVE (model names now come from env only) |
| `lib/ai/enrichment.ts`, `lib/ai/prompts/*`, `lib/ai/research.ts`, `lib/ai/sources.ts`, `lib/ai/trip-*` | Free-form AI trip planner prompts and validation | REMOVE (free-form planner product is gone) |
| `lib/ai/cache.ts`, `lib/ai/errors.ts` | In-memory AI cache / error type | REMOVE (new gateway has its own tiny cache and error result type) |
| `lib/search/tavily.ts` | Tavily search + extract REST client | KEEP-AS-ADAPTER (becomes `TavilyWebSearchProvider`) |
| `lib/places/google-client.ts`, `lib/places/env.ts`, `lib/places/schemas.ts`, `lib/places/usage.ts`, `lib/places/categories.ts` | Google Places (New) text search, field mask, daily cap | KEEP-AS-ADAPTER (becomes `GooglePlacesProvider`; Places cache now lives in `places_cache`) |
| `lib/places/build-plan.ts`, `plan-places.ts`, `request-plan.ts`, `shape.ts`, `extras.ts`, `ai-fallback.ts`, `clean.ts`, `index.ts` | Free-form plan shaping, AI fallback places, extras | REMOVE (planner engine replaces it; categories come from settings) |
| `lib/routing/osrm-client.ts`, `matrix.ts`, `config.ts`, `types.ts` | OSRM table matrix, estimate fallback, cache | KEEP-AS-ADAPTER / REUSE-ALGORITHM (`OsrmRoutesProvider`; matrix estimation and types move to `packages/core`) |
| `lib/routing/optimizer.ts`, `order.ts`, `geo.ts`, `select.ts`, `day-routing.ts`, `integrate.ts`, `interests.ts`, `plan-routing.ts`, `timeline.ts` | Clustering/assignment, Held-Karp + 2-opt ordering, day routing | REUSE-ALGORITHM (geo, travel matrix, ordering, clustering ideas become pure functions in `packages/core/src/planner`) |
| `lib/budget.ts` | Free-form budget style factors and 10% reserve | REMOVE (replaced by deterministic `priceItinerary` with source tags) |
| `lib/weather/*`, `lib/currency/*` | Not present in this snapshot (no Open-Meteo or Frankfurter code found) | OPEN-METEO: new `WeatherProvider`; Frankfurter: REMOVE (new `CurrencyProvider` uses open.er-api.com) |
| `lib/supabase/client.ts`, `server.ts`, `proxy.ts`, `config.ts` | Supabase browser/server/proxy clients | KEEP (moved to `packages/db`) |
| `lib/supabase/service.ts` | Service-role client | KEEP (server-only, admin/cron only; never imported by apps/web) |
| `lib/auth/validation.ts` | Email/password schema, safe next path, friendly auth errors | KEEP (moved to `packages/core/src/auth`) |
| `lib/trips/*`, `lib/storage*.ts`, `lib/tripInput.ts`, `lib/planNormalize.ts` | Old guest/cloud `trips` flows | REMOVE (replaced by carts + booking requests) |
| `lib/hotels/*` (MakeMyTrip links, browser provider, parsers) | Scraping/browser hotel provider | REMOVE (hard rule: no scraping/stealth browsers; replaced by admin-guided supplier link templates + manual booking) |
| `lib/mock/*` | Sample data for the old planner | REMOVE |
| `lib/client/*`, `lib/api.ts`, `lib/appName.ts`, `lib/constants.ts`, `lib/dates.ts`, `lib/format.ts`, `lib/motion.ts`, `lib/rateLimit.ts`, `lib/utils.ts`, `lib/planNormalize.ts` | Old client helpers and brand strings | REMOVE (brand name lives only in `packages/core/src/config/brand.ts`) |
| `lib/schemas/*` | Old free-form plan/enrichment schemas | REMOVE (new schemas in `packages/core/src/schemas`) |
| `app/page.tsx`, `app/planner`, `app/discover`, `app/explore`, `app/safety`, `app/about`, `app/trips`, `app/plan/[id]` | Old marketing, planner form, discovery, safety, My Trips, Leaflet plan view | REMOVE (rebuilt as TripBroker pages in Phase 6) |
| `app/login`, `signup`, `forgot-password`, `reset-password`, `auth/callback` | Supabase email auth pages/routes | REBUILD on the kept Supabase auth helpers (moved into `apps/web` in Phase 6) |
| `app/api/plan`, `discover`, `whatif`, `safety`, `enrich/*`, `plan/enhance`, `admin/llm-usage` | Free-form AI endpoints | REMOVE |
| `components/*` (home, planner, plan, discover, trips, illustrations, motion, wander, auth, ui) | Old UI | REMOVE (rebuilt with the teal/amber design system in `packages/ui`) |
| `components/plan/PlanMap.tsx` + `leaflet` dependency | Leaflet map over plan places | REMOVE (Google Places terms: plan page uses list/timeline, not a non-Google map) |
| `store/planner.ts` | Zustand planner state | REMOVE |
| `proxy.ts` (root) | Next 16 session refresh | REBUILD inside each app |
| `supabase/schema.sql` (`trips` table + RLS) | Old trips storage | REMOVE (replaced by new migrations) |
| `supabase/llm.sql` | LLM quota/cache RPCs | REMOVE (not needed after conversion) |
| `scripts/*` | Old benchmark/probe helpers | REMOVE |
| `tests/*` (old) | Tests for removed modules | REMOVE; replaced by new Vitest + Playwright suites |
| `docs/*` (old notes, screenshots) | Historical WanderWise notes | REMOVE; replaced by the TripBroker docs set |

## Kept capabilities that become adapters or pure engines

1. `LlmProvider`: Gemini + Groq (env `LLM_PRIMARY` / `LLM_FALLBACK`), Zod-validated, retry once, template fallback.
2. `WebSearchProvider`: Tavily.
3. `PlacesProvider`: Google Places (New), minimal field mask, no 429 retry, usage logging.
4. `RoutesProvider`: Google Routes `computeRouteMatrix` default; OSRM adapter kept switchable via `ROUTES_PROVIDER`.
5. `WeatherProvider`: Open-Meteo forecast/archive, gated by `WEATHER_ENABLED`.
6. `CurrencyProvider`: open.er-api.com v6 latest, DB-backed 24 h FX cache.
7. `EmailProvider`: Resend, used only by the outbox worker.
8. Pure engines: `priceItinerary`, clustering, hub picking, hub ordering (NN + 2-opt), night allocation, day filling, meal slots, transfer mode choice, supplier link builder, publish guard.

## Baseline check

`node_modules` was installed with npm at the repo root; the workspace conversion installs
with pnpm. The uncommitted `route-optimizer` work and the accidental nested `untitled-project/`
folder were left untouched (`untitled-project/` is now gitignored).
