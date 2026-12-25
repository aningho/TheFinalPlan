/*
 * My Requests list: every request owned by the signed-in user, with its status
 * timeline, voucher links (signed URLs), status badges and a Cancel button that
 * only appears while status is 'new'.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { bookingSnapshotSchema } from "@tripbroker/core";
import { Alert, Badge, Card, Money, PageHeader } from "@tripbroker/ui";
import { getSupabaseServer } from "@/lib/supabase";
import { formatDateOnly, formatDateTime, humanize, statusTone } from "@/lib/display";
import { loadRequestExtras } from "@/lib/request-loaders";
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
  created_at: string;
};

export default async function MyRequestsPage() {
  const supabase = await getSupabaseServer();
  if (!supabase) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-10">
        <Alert tone="warning">Supabase is not configured for the user site yet.</Alert>
      </main>
    );
  }
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login?next=/requests");

  const { data } = await supabase
    .from("booking_requests")
    .select(
      "id, plan_id, plan_version, start_date, travellers, snapshot, total_inr, status, payment_status, created_at",
    )
    .order("created_at", { ascending: false });
  const requests = (data ?? []) as RequestRow[];
  const { eventsByRequest, vouchersByRequest } = await loadRequestExtras(
    supabase,
    requests.map((request) => request.id),
  );

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <PageHeader
        title="My requests"
        description="Track every booking request: status timeline, vouchers and the frozen price snapshot at the time you sent it."
      />
      {requests.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">You have not sent a booking request yet.</p>
          <div className="mt-4">
            <Link href="/" className="font-semibold text-primary underline">
              Browse ready-made plans
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {requests.map((request) => {
            const snapshot = bookingSnapshotSchema.safeParse(request.snapshot);
            const events = eventsByRequest.get(request.id) ?? [];
            const vouchers = vouchersByRequest.get(request.id) ?? [];
            return (
              <Card key={request.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-ink">
                      {snapshot.success
                        ? snapshot.data.planTitle ??
                          `${snapshot.data.destinationName ?? "Plan"} · ${snapshot.data.durationDays} days`
                        : "Booking request"}
                    </h2>
                    <p className="mt-1 text-xs text-muted">
                      Request <span className="font-mono">{request.id.slice(0, 8)}</span> · start{" "}
                      {formatDateOnly(request.start_date)} · sent {formatDateTime(request.created_at)} ·
                      plan v{request.plan_version}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={statusTone(request.status)}>{humanize(request.status)}</Badge>
                    <Badge tone={statusTone(request.payment_status)}>
                      {humanize(request.payment_status)}
                    </Badge>
                  </div>
                </div>

                <p className="text-sm text-ink">
                  Snapshot total: <Money amount={Number(request.total_inr)} />{" "}
                  <span className="text-xs text-muted">
                    (price lines frozen at request time)
                  </span>
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={`/requests/${request.id}`}
                    className="inline-flex min-h-touch items-center rounded-pill border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-primary-soft"
                  >
                    View price breakdown &amp; items
                  </Link>
                  {request.status === "new" ? (
                    <CancelRequestButton requestId={request.id} />
                  ) : (
                    <span className="text-xs text-muted">
                      Cancellation is only possible while a request is new.
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-ink">Status timeline</h3>
                  {events.length === 0 ? (
                    <p className="mt-1 text-xs text-muted">No events recorded.</p>
                  ) : (
                    <ol className="mt-2 space-y-1 border-l-2 border-line pl-4 text-sm">
                      {events.map((event) => (
                        <li key={event.id}>
                          <Badge tone={statusTone(event.status)}>{humanize(event.status)}</Badge>{" "}
                          <span className="text-xs text-muted">
                            {formatDateTime(event.created_at)}
                          </span>
                          {event.note ? <p className="text-xs text-ink">{event.note}</p> : null}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                {vouchers.length > 0 ? (
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Vouchers</h3>
                    <ul className="mt-2 space-y-1 text-sm">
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
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}
