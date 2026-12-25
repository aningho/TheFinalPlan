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

See `docs/OPEN_QUESTIONS.md` for decisions that need the owner's attention.
