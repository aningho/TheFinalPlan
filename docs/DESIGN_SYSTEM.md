# Design system — TripBroker

Both apps share one light-only theme sourced from `packages/ui`.

## Where things live

- **Colours**: CSS variables in `packages/ui/src/styles/tokens.css`.
- **Tailwind mapping**: `packages/ui/tailwind-preset.ts`, imported by both `tailwind.config.ts` files.
- **Non-CSS constants** (theme-colour meta): `packages/ui/theme.ts`.
- **Components**: `packages/ui/src/components/` (`SourceBadge`, `Money`, `Button`, `Card`,
  `Input`, `Textarea`, `Select`, `Label`, `Alert`, `Badge`, `PageHeader`).
- **Fonts**: Fraunces for headings and Inter for body via `next/font/google` in both root layouts.

## Palette

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#FAF8F4` | Page background |
| `--color-surface` | `#FFFFFF` | Cards and inputs |
| `--color-teal` | `#0E7C66` | Primary buttons, links, normal mode |
| `--color-amber` | `#F2A413` | Accent highlights, estimates |
| `--color-navy` / `--color-gold` | `#1B2A41` / `#B8892B` | Every Luxury-mode surface |
| `--color-live` | `#1E7A3C` | Live source badges (green) |
| `--color-web` | `#1F5FA8` | Web source badges (blue) |
| `--color-estimate` | `#7A4E00` | Estimate source badges (amber) |

The old blue/violet glass theme and the `--travel` token were removed in the Phase 1 rewrite;
no `dark:` classes or `prefers-color-scheme` rules exist.

## Rules

- **Light mode only**: `color-scheme: light` on `:root`; no theme toggle.
- **Source badges**: `SourceBadge` renders live (green), web (blue) or estimate (amber) purely from
  the tag's `source`, with an accessible tooltip via `title` + `aria-label`. A web tag can never
  render as live.
- **Money**: always `Intl.NumberFormat('en-IN')` via `formatInr` in `packages/core` (re-exported
  by `packages/ui`).
- **Touch targets**: interactive controls use the `min-h-touch` / `min-w-touch` tokens (44px).
- **Reduced motion**: both `globals.css` files disable animations/transitions under
  `prefers-reduced-motion: reduce`.
- **Contrast**: text tokens were chosen for WCAG AA contrast on their paired backgrounds
  (teal/amber/navy/gold text only on light or navy surfaces as paired).
