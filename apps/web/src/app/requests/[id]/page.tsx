/*
 * Request detail (owner only via RLS): frozen snapshot price breakdown, status
 * timeline, booked items, signed voucher links, and Cancel only while status is
 * still 'new'. A cancelled request keeps its snapshot unchanged.
 */
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { bookingSnapshotSchema, travellersSchema } from "@tripbroker/core";
import { Alert, Badge, Card, Money, PageHeader } from "@tripbroker/ui";
import { getSupabaseServer } from "@/lib/supabase";
import { formatDateOnly, formatDateTime, humanize, statusTone } from "@/lib/display";
import { loadRequestExtras } from "@/lib/request-loaders";
import { PriceTable } from "@/components/PriceTable";
import { CancelRequestButton } from "@/components/CancelRequestButton";

export const dynamic = "force-dynamic";

type RequestRow = {
  id: string;
  plan_id: string;
  plan_version: number;
  start_date: string;
  travellers: unknown;
  snapshot: unknown;
  total_inr: number | string;
  status: string;
  payment_status: string;
  admin_notes: string | null;
  price_checked_at: string | null;
  created_at: string;
};

export default async function RequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await getSupabaseServer();
  if (!supabase) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-10">
        <Alert tone="warning">Supabase is not configured for the user site yet.</Alert>
      </main>
    );
  }
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect(`/login?next=${encodeURIComponent(`/requests/${id}`)}`);

  const { data } = await supabase
    .from("booking_requests")
    .select(
      "id, plan_id, plan_version, start_date, travellers, snapshot, total_inr, status, payment_status, admin_notes, price_checked_at, created_at",
    )
    .eq("id", id)
    .maybeSingle();
  const request = (data as RequestRow | null) ?? null;
  if (!request) notFound();

  const snapshot = bookingSnapshotSchema.safeParse(request.snapshot);
  const travellers = travellersSchema.safeParse(request.travellers);
  const { eventsByRequest, itemsByRequest, vouchersByRequest } = await loadRequestExtras(supabase, [id]);
  const events = eventsByRequest.get(id) ?? [];
  const items = itemsByRequest.get(id) ?? [];
  const vouchers = vouchersByRequest.get(id) ?? [];

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-10">
      <div>
        <Link href="/requests" className="text-sm font-medium text-primary underline">
          ← My requests
        </Link>
      </div>
      <PageHeader
        title={`Request ${request.id.slice(0, 8)}`}
        description={`Sent ${formatDateTime(request.created_at)} · plan version ${request.plan_version} · status updated as the owner books each item.`}
        actions={
          <>
            <Badge tone={statusTone(request.status)}>{humanize(request.status)}</Badge>
            <Badge tone={statusTone(request.payment_status)}>
              {humanize(request.payment_status)}
            </Badge>
          </>
        }
      />

      {request.status === "new" ? (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            You can cancel this request while its status is still new.
          </p>
          <CancelRequestButton requestId={request.id} />
        </Card>
      ) : null}

      <div className="grid gap-6 sm:grid-cols-2">
        <Card className="space-y-2">
          <h2 className="text-lg font-semibold text-ink">Trip snapshot</h2>
          {snapshot.success ? (
            <>
              <p className="text-sm">
                <span className="text-muted">Plan:</span>{" "}
                {snapshot.data.planTitle ?? "Not available"}
              </p>
              <p className="text-sm">
                <span className="text-muted">Destination:</span>{" "}
                {snapshot.data.destinationName ?? "Not available"}
              </p>
              <p className="text-sm">
                <span className="text-muted">Start date:</span>{" "}
                {formatDateOnly(snapshot.data.startDate)}
              </p>
              <p className="text-sm">
                <span className="text-muted">Mode / duration:</span>{" "}
                {humanize(snapshot.data.mode)} · {snapshot.data.durationDays} days
              </p>
              <p className="text-xs text-muted">
                Snapshot captured {formatDateTime(snapshot.data.captured_at)}
                {snapshot.data.price.valid_until
                  ? ` · quote valid until ${formatDateTime(snapshot.data.price.valid_until)}`
                  : ""}
              </p>
            </>
          ) : (
            <Alert tone="warning">Snapshot data could not be read.</Alert>
          )}
        </Card>

        <Card className="space-y-2">
          <h2 className="text-lg font-semibold text-ink">Travellers</h2>
          {travellers.success ? (
            <>
              <p className="text-sm text-muted">Count: {travellers.data.count}</p>
              {travellers.data.details.length === 0 ? (
                <p className="text-sm text-muted">No traveller names supplied.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {travellers.data.details.map((traveller, index) => (
                    <li key={`${traveller.full_name}-${index}`}>
                      <span className="font-medium text-ink">{traveller.full_name}</span>
                      {traveller.date_of_birth ? (
                        <span className="ml-2 text-xs text-muted">
                          DOB {traveller.date_of_birth}
                        </span>
                      ) : null}
                      {traveller.notes ? (
                        <span className="ml-2 text-xs text-muted">({traveller.notes})</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <Alert tone="warning">Traveller data could not be read.</Alert>
          )}
          {request.admin_notes ? (
            <p className="whitespace-pre-line text-xs text-muted">
              Note from the owner: {request.admin_notes}
            </p>
          ) : null}
        </Card>
      </div>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Price snapshot</h2>
        <p className="text-xs text-muted">
          This is the exact price breakdown stored with your request. Later changes to the plan or
          settings never change it. Snapshot total: <Money amount={Number(request.total_inr)} />.
        </p>
        {snapshot.success ? <PriceTable breakdown={snapshot.data.price} /> : null}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Items the owner is booking</h2>
        {items.length === 0 ? (
          <p className="text-sm text-muted">No booking items are attached yet.</p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-md bg-background px-3 py-2 text-sm"
              >
                <div>
                  <span className="font-medium text-ink">{item.name}</span>
                  <p className="text-xs text-muted">
                    {humanize(item.kind)}
                    {item.city ? ` · ${item.city}` : ""}
                    {item.start_date ? ` · ${formatDateOnly(item.start_date)}` : ""}
                    {item.confirmation_number
                      ? ` · confirmation ${item.confirmation_number}`
                      : ""}
                  </p>
                </div>
                <div className="text-right">
                  <Badge tone={statusTone(item.status)}>{humanize(item.status)}</Badge>
                  {item.actual_price !== null && item.actual_price !== undefined ? (
                    <p className="mt-1 text-xs text-muted">
                      Actual: <Money amount={Number(item.actual_price)} />
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {vouchers.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-ink">Vouchers</h2>
          <ul className="space-y-1 text-sm">
            {vouchers.map((voucher) => (
              <li key={voucher.id}>
                {voucher.name}:{" "}
                {voucher.url ? (
                  <a
                    href={voucher.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-primary underline"
                  >
                    Open voucher (1 h link)
                  </a>
                ) : (
                  <span className="text-xs text-muted">Link unavailable</span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Status timeline</h2>
        {events.length === 0 ? (
          <p className="text-sm text-muted">No events recorded yet.</p>
        ) : (
          <ol className="space-y-2 border-l-2 border-line pl-4">
            {events.map((event) => (
              <li key={event.id} className="text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={statusTone(event.status)}>{humanize(event.status)}</Badge>
                  <span className="text-xs text-muted">{formatDateTime(event.created_at)}</span>
                </div>
                {event.note ? <p className="mt-1 text-ink">{event.note}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </Card>
    </main>
  );
}
