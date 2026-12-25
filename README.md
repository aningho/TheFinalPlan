# TripBroker

TripBroker sells ready-made trips. This repository is a pnpm monorepo:

- `apps/web` — the user-facing site (catalogue, plan detail, cart, booking requests, profile).
- `apps/admin` — the owner console (requests, plan generation/review, settings, suppliers, usage, audit).
- `packages/core` — pure TypeScript: brand config, schemas, source tags, pricing engine, planner algorithms, provider adapters.
- `packages/db` — Supabase client factories and query helpers.
- `packages/ui` — shared tokens and components.
- `supabase/migrations` + `supabase/seed.sql` — database schema, RLS and seed data.
- `docs/` — audit, decisions, open questions, deploy guide and owner manual.

## Local development

```bash
pnpm install
pnpm dev:web     # http://localhost:3000
pnpm dev:admin   # http://localhost:3001
```

Checks:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm test:e2e
```

Environment variable names are listed in `apps/web/.env.example` and `apps/admin/.env.example`.
The owner creates the values; see `docs/DEPLOY.md` and `docs/OWNER_MANUAL_STEPS.md`.

Playwright (`pnpm test:e2e`) always runs the admin-without-MFA gate and the public home smoke test.
The full user/admin booking flows need a live Supabase project and credentials; they skip unless
`E2E_LIVE=true` and the documented `E2E_ADMIN_*` env vars are set (see `docs/OPEN_QUESTIONS.md`).

## Docs

- `docs/AUDIT.md` — what was kept, reused or removed from the old WanderWise repo
- `docs/DECISIONS.md` — every default taken while converting
- `docs/OPEN_QUESTIONS.md` — owner decisions still needed
- `docs/LIVE_VS_ESTIMATE.md` — source tags for every value
- `docs/SUPPLIER_LINKS.md` — templates, placeholders, TEST LINK verification
- `docs/GOOGLE_TERMS.md` — what we store, cache, hydrate and attribute
- `docs/DEPLOY.md` — Vercel projects, env var names per app
- `docs/OWNER_MANUAL_STEPS.md` — the owner's checklist
- `docs/DESIGN_SYSTEM.md` — tokens, fonts, badges, accessibility

