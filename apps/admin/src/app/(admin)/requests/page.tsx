/*
 * Requests table with a status filter. Each row links to the request detail
 * page where bookings and supplier links are handled.
 */
import Link from "next/link";
import { Badge, Card, Money, PageHeader } from "@tripbroker/ui";
import { requireAdminPage } from "@/lib/auth";
import { formatDateOnly, formatDateTime, humanize, statusTone } from "@/lib/display";

export const dynamic = "force-dynamic";

const STATUSES = ["new", "in_progress", "booked", "problem", "completed", "cancelled"] as const;

type RequestListRow = {
  id: string;
  status: string;
  payment_status: string;
  total_inr: number | string;
  start_date: string;
  created_at: string;
  travellers: unknown;
  plan_version: number;
};

function travellerCount(travellers: unknown): number | null {
  if (travellers && typeof travellers === "object" && "count" in travellers) {
    const count = Number((travellers as { count: unknown }).count);
    return Number.isFinite(count) ? count : null;
  }
  return null;
}

export default async function AdminRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const activeStatus = status && (STATUSES as readonly string[]).includes(status) ? status : null;
  const ctx = await requireAdminPage();

  let query = ctx.admin
    .from("booking_requests")
    .select("id, status, payment_status, total_inr, start_date, created_at, travellers, plan_version")
    .order("created_at", { ascending: false })
    .limit(200);
  if (activeStatus) query = query.eq("status", activeStatus);
  const { data } = await query;
  const rows = (data ?? []) as RequestListRow[];

  return (
    <div>
      <PageHeader
        title="Booking requests"
        description="Customer requests awaiting manual booking. Status and payment updates are recorded manually."
      />
      <nav aria-label="Filter by status" className="mb-4 flex flex-wrap gap-2">
        <Link
          href="/requests"
          className={`inline-flex min-h-touch items-center rounded-pill border px-3 text-sm font-medium ${
            activeStatus === null
              ? "border-primary bg-primary text-primary-foreground"
              : "border-line bg-surface text-muted hover:bg-primary-soft"
          }`}
        >
          All
        </Link>
        {STATUSES.map((item) => (
          <Link
            key={item}
            href={`/requests?status=${item}`}
            className={`inline-flex min-h-touch items-center rounded-pill border px-3 text-sm font-medium ${
              activeStatus === item
                ? "border-primary bg-primary text-primary-foreground"
                : "border-line bg-surface text-muted hover:bg-primary-soft"
            }`}
          >
            {humanize(item)}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">No booking requests match this filter.</p>
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Request</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Start date</th>
                <th className="px-4 py-3">Travellers</th>
                <th className="px-4 py-3">Quoted total</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-line/60 last:border-b-0">
                  <td className="px-4 py-3">
                    <Link href={`/requests/${row.id}`} className="font-mono text-xs font-semibold text-primary underline">
                      {row.id.slice(0, 8)}
                    </Link>
                    <span className="ml-2 text-xs text-muted">v{row.plan_version}</span>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={statusTone(row.status)}>{humanize(row.status)}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={statusTone(row.payment_status)}>{humanize(row.payment_status)}</Badge>
                  </td>
                  <td className="px-4 py-3">{formatDateOnly(row.start_date)}</td>
                  <td className="px-4 py-3">{travellerCount(row.travellers) ?? "Not available"}</td>
                  <td className="px-4 py-3">
                    <Money amount={Number(row.total_inr)} />
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{formatDateTime(row.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
