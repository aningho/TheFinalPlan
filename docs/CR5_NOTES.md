# CR5 Notes

Notes for change request #5. Each part lists what was checked, what changed,
and any limits found while building it.

---

## Part 2 — My Trips delete flicker

### What was checked

The audit read `app/trips/page.tsx`, `components/trips/TripsPageClient.tsx`,
`components/ui/Modal.tsx`, `lib/trips/*` (index, cloud, guest, types),
`components/auth/AuthProvider.tsx` and `components/wander/Reveal.tsx`.

Working through the likely causes from the request:

| Likely cause | Found here? | Why |
|---|---|---|
| List cleared/refetched, skeleton/empty/signed-out flash | Partly | `setLoading(true)` ran on every load, and the list re-render briefly had zero cards. The grid was also collapsed by the flip (below), so the page under it jumped. |
| `router.refresh()` / revalidation | No | The trips page never calls `router.refresh()` and has no Suspense boundary. |
| Auth state returning to "loading" | No | `AuthProvider` only sets `loading` on the first `getUser()`; `onAuthStateChange` keeps the last user. The page did, however, gate on `authLoading` unconditionally. |
| Missing exit transition / unstable keys | No | Keys are `trip.id` and the card list already used a Flip animation. The flip itself was the problem. |
| Dialog body-scroll lock shifts layout | Yes | The modal sets `overflow: hidden`, removing the scrollbar and shifting the page ~15px. |
| Reveal animations restarting | No | The trips grid uses no `Reveal` wrapper; `Reveal` already has `viewport={{ once: true }}`. ST is used by the global smooth-scroll, so one debounced refresh is still added. |
| Error rollback resetting the whole list | Yes | `confirmDelete` captured `previous = trips` and assigned the whole array back on failure. |

### The real cause (measured)

`Flip.from(state, { absolute: true })` makes GSAP set `position: absolute` on
the remaining cards **immediately**, before the tween runs. That removes them
from the grid flow, so the grid has almost no height for the whole 0.45s
animation. The empty state and footer are painted underneath, then snap back.

Measured in a real browser with an isolated GSAP harness (4 cards, delete one):

```
absolute: true   grid height 364px → 24px   (collapsed, cards absolute)
absolute: false  grid height 364px → 364px  (stable, cards static)
```

That 340px collapse is the "looks broken for about a second, then fixes
itself" symptom.

### What changed

- **`components/trips/TripsPageClient.tsx`**
  - Removed `absolute: true` from the Flip and shortened it to 0.35s, so the
    layout height stays stable while the cards slide.
  - Added a `loaded` flag. The skeleton shows only before the first load
    (`shouldShowAuthSkeleton`), and the empty state only when
    `shouldShowEmptyState(loaded, trips)` is true, so an optimistic delete can
    never flash either one.
  - The `wanderwise:trips-changed` listener now reloads **quietly** (keeps
    cards on screen) instead of resetting to the skeleton.
  - Delete keeps the removed card's index and, on failure, restores only that
    card at its old position (`restoreTripLocally`) instead of the whole list.
  - Added one debounced `ScrollTrigger.refresh()` after the list height
    changes.
- **`lib/trips/list-state.ts`** (new): the pure list helpers above, so the
  behaviour is unit-tested without Supabase.
- **`app/globals.css`**: `scrollbar-gutter: stable` on `html`, so opening the
  delete dialog no longer shifts the page.
- **`tests/trips-list-state.test.ts`** (new): first / middle / last / only
  delete, rollback position, no-mutation and the skeleton/empty-state gates.

### Verified

- Build, lint and all tests pass.
- Browser checks at 1440×900 and 390×844: no console errors, no page errors,
  no horizontal overflow, `scrollbar-gutter` is `stable`.
- The fix was confirmed against the real GSAP build, not assumed.

### Limit

I did not sign in to the owner's live Supabase project to click through a
real delete (that would mean creating an account on their project). The state
logic is unit-tested and the layout behaviour was measured directly in the
browser instead.
