/*
 * Booking request confirmation page: shows the exact plan, start date,
 * travellers and recomputed price, then collects traveller names and calls the
 * request API (which stores the immutable snapshot and clears the cart item).
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  priceItinerary,
  travellersSchema,
  type SettingsMap,
} from "@tripbroker/core";
import { getProfile, getPublishedPlan, getSettingsMap } from "@tripbroker/db";
import { Alert, Badge, Card, Money, PageHeader } from "@tripbroker/ui";
import { getSupabaseServer } from "@/lib/supabase";
import { getFxRateForWeb } from "@/lib/fx";
import { formatDateOnly } from "@/lib/display";
import { PriceTable } from "@/components/PriceTable";
import { BookingRequestForm, type TravellerDraft } from "@/components/BookingRequestForm";

export const dynamic = "force-dynamic";

type SavedTravellerLike = { full_name?: unknown; date_of_birth?: unknown; notes?: unknown };

function savedTravellerDrafts(raw: unknown): TravellerDraft[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const value = entry as SavedTravellerLike;
      const fullName = typeof value.full_name === "string" ? value.full_name : "";
      if (!fullName) return null;
      return {
        full_name: fullName,
        date_of_birth: typeof value.date_of_birth === "string" ? value.date_of_birth : "",
        notes: typeof value.notes === "string" ? value.notes : "",
      };
    })
    .filter((entry): entry is TravellerDraft => entry !== null);
}

export default async function BookingRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string }>;
}) {
  const { item: cartItemId } = await searchParams;
  const supabase = await getSupabaseServer();
  if (!supabase) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <Alert tone="warning">Supabase is not configured for the user site yet.</Alert>
      </main>
    );
  }
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    redirect(`/login?next=${encodeURIComponent(`/request?item=${cartItemId ?? ""}`)}`);
  }
  if (!cartItemId) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <Alert tone="warning">
          No cart item selected. <Link href="/cart" className="font-semibold underline">Go to your cart</Link>.
        </Alert>
      </main>
    );
  }

  const { data: cart } = await supabase
    .from("carts")
    .select("id")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  const { data: cartItem } = cart
    ? await supabase
        .from("cart_items")
        .select("id, plan_id, start_date, travellers")
        .eq("id", cartItemId)
        .eq("cart_id", cart.id)
        .maybeSingle()
    : { data: null };

  if (!cartItem || !cartItem.start_date) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <Alert tone="warning">
          That cart item is no longer available (or has no start date).{" "}
          <Link href="/cart" className="font-semibold underline">Back to cart</Link>.
        </Alert>
      </main>
    );
  }

  let plan;
  try {
    plan = await getPublishedPlan(supabase, cartItem.plan_id as string);
  } catch {
    plan = null;
  }
  if (!plan) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <Alert tone="warning">
          This plan is no longer published. <Link href="/" className="font-semibold underline">Browse plans</Link>.
        </Alert>
      </main>
    );
  }

  let settings: SettingsMap = {};
  try {
    settings = await getSettingsMap(supabase, { publicOnly: true });
  } catch {
    settings = {};
  }
  const travellersParsed = travellersSchema.safeParse(cartItem.travellers);
  const travellers = travellersParsed.success ? travellersParsed.data : { count: 1, details: [] };
  const fxRate = await getFxRateForWeb(supabase, plan.currency);

  let priced = null;
  let priceError: string | null = null;
  try {
    priced = priceItinerary(plan, cartItem.start_date, travellers, settings, fxRate);
  } catch (error) {
    priceError = error instanceof Error ? error.message : "Could not compute the quote.";
  }

  const profile = await getProfile(supabase, userData.user.id);
  const savedTravellers = savedTravellerDrafts(
    (profile as { saved_travellers?: unknown } | null)?.saved_travellers,
  );
  const startDate = cartItem.start_date as string;

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-10">
      <div>
        <Link href="/cart" className="text-sm font-medium text-primary underline">
          ← Back to cart
        </Link>
      </div>
      <PageHeader
        title="Confirm your booking request"
        description="Check the details below, add traveller names, and send the request. This does not charge you; the owner confirms prices and books everything by hand."
      />

      <Card className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold text-ink">
              {plan.title ?? `${plan.destinationName ?? "Plan"} · ${plan.durationDays} days`}
            </h2>
            <p className="mt-1 text-sm text-muted">
              Start date {formatDateOnly(startDate)} · {travellers.count} traveller
              {travellers.count === 1 ? "" : "s"} · plan version {plan.version}
            </p>
          </div>
          <Badge tone={plan.mode === "luxury" ? "navy" : "teal"}>
            {plan.mode === "luxury" ? "Luxury" : "Normal"}
          </Badge>
        </div>
        {priced ? (
          <>
            <p className="text-2xl font-semibold text-primary">{Money({ amount: priced.total })}</p>
            <PriceTable breakdown={priced} />
          </>
        ) : (
          <Alert tone="danger">Price not available: {priceError ?? "pricing settings incomplete."}</Alert>
        )}
      </Card>

      {priced ? (
        <BookingRequestForm
          cartItemId={cartItem.id as string}
          count={travellers.count}
          initialDetails={savedTravellers}
          startDate={startDate}
        />
      ) : (
        <Card>
          <p className="text-sm text-muted">
            A request cannot be sent until a price can be computed.
          </p>
        </Card>
      )}
    </main>
  );
}
