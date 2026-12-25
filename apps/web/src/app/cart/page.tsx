/*
 * Cart page: loads the signed-in user's cart through RLS, RE-CHECKS every price
 * against the current plan version and public settings, shows "Price changed"
 * with old and new values when it differs, updates the snapshot, and links to
 * the booking request confirmation page.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  priceBreakdownSchema,
  priceItinerary,
  travellersSchema,
  type PriceBreakdown,
  type TripPlan,
} from "@tripbroker/core";
import { getPublishedPlan, getSettingsMap } from "@tripbroker/db";
import { Alert, Badge, Card, Money, PageHeader, SourceBadge } from "@tripbroker/ui";
import { getSupabaseServer } from "@/lib/supabase";
import { getFxRateForWeb } from "@/lib/fx";
import { formatDateOnly, nowIso } from "@/lib/display";
import { CartItemActions } from "@/components/CartItemActions";

export const dynamic = "force-dynamic";

type CartItemRow = {
  id: string;
  plan_id: string;
  start_date: string | null;
  travellers: unknown;
  price_snapshot: unknown;
  added_at: string;
};

type CheckedItem = {
  item: CartItemRow;
  plan: TripPlan | null;
  travellersCount: number;
  oldTotal: number | null;
  oldSource: PriceBreakdown["total"]["source"] | null;
  newBreakdown: PriceBreakdown | null;
  changed: boolean;
  error: string | null;
};

export default async function CartPage() {
  const supabase = await getSupabaseServer();
  if (!supabase) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-10">
        <Alert tone="warning">Supabase is not configured for the user site yet.</Alert>
      </main>
    );
  }
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login?next=/cart");

  const { data: cart } = await supabase
    .from("carts")
    .select("id")
    .eq("user_id", userData.user.id)
    .maybeSingle();

  const checked: CheckedItem[] = [];
  if (cart) {
    const { data: cartItems } = await supabase
      .from("cart_items")
      .select("id, plan_id, start_date, travellers, price_snapshot, added_at")
      .eq("cart_id", cart.id)
      .order("added_at", { ascending: false });
    const items = (cartItems ?? []) as CartItemRow[];
    let settings = {};
    try {
      settings = await getSettingsMap(supabase, { publicOnly: true });
    } catch {
      settings = {};
    }
    const checkedAt = nowIso();

    for (const item of items) {
      let plan: TripPlan | null = null;
      try {
        plan = await getPublishedPlan(supabase, item.plan_id);
      } catch {
        plan = null;
      }
      const travellersParsed = travellersSchema.safeParse(item.travellers);
      const travellers = travellersParsed.success
        ? travellersParsed.data
        : { count: 1, details: [] };
      const oldBreakdown = priceBreakdownSchema.safeParse(item.price_snapshot);
      const oldTotal = oldBreakdown.success ? oldBreakdown.data.total.value : null;
      const oldSource = oldBreakdown.success ? oldBreakdown.data.total.source : null;

      let newBreakdown: PriceBreakdown | null = null;
      let error: string | null = null;
      if (plan && item.start_date) {
        try {
          const fxRate = await getFxRateForWeb(supabase, plan.currency);
          newBreakdown = priceItinerary(plan, item.start_date, travellers, settings, fxRate);
        } catch (priceError) {
          error =
            priceError instanceof Error
              ? priceError.message
              : "Could not re-check the price right now.";
        }
      } else if (!plan) {
        error = "This plan is no longer published.";
      } else {
        error = "This cart item has no start date. Remove it and pick a date again.";
      }

      const changed =
        newBreakdown !== null &&
        (oldTotal === null || newBreakdown.total.value !== oldTotal);
      if (changed && newBreakdown) {
        await supabase
          .from("cart_items")
          .update({ price_snapshot: newBreakdown, updated_at: checkedAt })
          .eq("id", item.id);
      }

      checked.push({
        item,
        plan,
        travellersCount: travellers.count,
        oldTotal,
        oldSource,
        newBreakdown,
        changed,
        error,
      });
    }
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <PageHeader
        title="Your cart"
        description="Prices are re-checked every time you open this page. Quote changes are shown before you send a request."
      />
      {!cart || checked.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">Your cart is empty.</p>
          <div className="mt-4">
            <Link href="/" className="font-semibold text-primary underline">
              Browse ready-made plans
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {checked.map(({ item, plan, travellersCount, oldTotal, oldSource, newBreakdown, changed, error }) => (
            <Card key={item.id} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-ink">
                    {plan
                      ? plan.title ?? `${plan.destinationName ?? "Plan"} · ${plan.durationDays} days`
                      : "Plan no longer available"}
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Start date {formatDateOnly(item.start_date)} · {travellersCount} traveller
                    {travellersCount === 1 ? "" : "s"} · added {formatDateOnly(item.added_at)}
                  </p>
                </div>
                {plan ? <Badge tone={plan.mode === "luxury" ? "navy" : "teal"}>{plan.mode === "luxury" ? "Luxury" : "Normal"}</Badge> : null}
              </div>

              {changed ? (
                <Alert tone="warning">
                  <strong>Price changed.</strong> Old total: {oldTotal !== null ? Money({ amount: oldTotal }) : "Not available"}{" "}
                  {oldSource ? <SourceBadge source={oldSource} className="ml-1 align-middle" /> : null} → new total:{" "}
                  {newBreakdown ? Money({ amount: newBreakdown.total }) : "Not available"}{" "}
                  {newBreakdown ? <SourceBadge value={newBreakdown.total} className="ml-1 align-middle" /> : null}.
                </Alert>
              ) : newBreakdown ? (
                <p className="text-sm text-ink">
                  Current total: {Money({ amount: newBreakdown.total })} <SourceBadge value={newBreakdown.total} />
                </p>
              ) : null}

              {error ? <Alert tone="danger">{error}</Alert> : null}

              <div className="flex flex-wrap items-center gap-3">
                {plan && item.start_date && newBreakdown && !error ? (
                  <Link
                    href={`/request?item=${item.id}`}
                    className="inline-flex min-h-touch items-center rounded-pill border border-primary bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    Send booking request
                  </Link>
                ) : null}
                <CartItemActions cartItemId={item.id} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
