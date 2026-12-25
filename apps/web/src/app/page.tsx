/*
 * Home page: brand hero, published plan cards (from the database only), the
 * Normal/Luxury switch and compare table. Without Supabase it shows a calm
 * empty state instead of inventing plans.
 */
import { BRAND } from "@tripbroker/core";
import { getPublishedPlanCards } from "@tripbroker/db";
import { Alert, Card } from "@tripbroker/ui";
import { getSupabaseServer } from "@/lib/supabase";
import { PlanCatalogue } from "@/components/PlanCatalogue";
import type { PlanCard } from "@tripbroker/core";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await getSupabaseServer();
  let cards: PlanCard[] = [];
  let loadError: string | null = null;

  if (!supabase) {
    loadError = "Supabase is not configured for the user site yet.";
  } else {
    try {
      cards = await getPublishedPlanCards(supabase);
    } catch {
      loadError = "Could not load plans right now. Please try again in a moment.";
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10">
      <section className="rounded-card border border-line bg-primary-soft p-8 sm:p-12">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
          Ready-made trips
        </p>
        <h1 className="mt-2 max-w-3xl text-4xl font-semibold leading-tight text-ink sm:text-5xl">
          {BRAND.tagline}
        </h1>
        <p className="mt-4 max-w-2xl text-base text-muted">
          Choose a trip, pick your dates and travellers, and send a booking request. The owner
          checks every price by hand and books the hotels, transfers and tickets for you.
        </p>
      </section>

      <div className="mt-10">
        {loadError ? <Alert tone="warning">{loadError}</Alert> : null}
        {cards.length > 0 ? (
          <PlanCatalogue cards={cards} />
        ) : (
          <Card>
            <h2 className="text-xl font-semibold text-ink">No published plans yet</h2>
            <p className="mt-2 text-sm text-muted">
              The owner publishes ready-made trips from the admin console. Check back shortly.
            </p>
          </Card>
        )}
      </div>
    </main>
  );
}
