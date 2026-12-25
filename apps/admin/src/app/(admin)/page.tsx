/*
 * Admin dashboard: counts of new requests, problems, expiring quotes and
 * unreviewed pricing settings, plus active planner jobs.
 */
import Link from "next/link";
import { evaluatePublishGuard, readNumberSetting, type SettingsMap } from "@tripbroker/core";
import { getSettingsRows } from "@tripbroker/db";
import { Badge, Card, PageHeader } from "@tripbroker/ui";
import { requireAdminPage } from "@/lib/auth";
import { countExpiringQuotes, currentTimestamp, formatDateTime, humanize } from "@/lib/display";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const ctx = await requireAdminPage();
  const admin = ctx.admin;

  const [newRequests, problemRequests, openRequests, activeJobs, settingsRows] = await Promise.all([
    admin.from("booking_requests").select("id", { count: "exact", head: true }).eq("status", "new"),
    admin
      .from("booking_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "problem"),
    admin
      .from("booking_requests")
      .select("id, status, created_at")
      .in("status", ["new", "in_progress"]),
    admin
      .from("plan_jobs")
      .select("id, plan_id, status, progress, updated_at")
      .in("status", ["queued", "running"])
      .order("updated_at", { ascending: false }),
    getSettingsRows(admin),
  ]);

  const settingsMap = Object.fromEntries(settingsRows.map((row) => [row.key, row.value])) as SettingsMap;
  let expiringQuotes: number | null = null;
  try {
    const hours = readNumberSetting(settingsMap, "quote_validity_hours");
    expiringQuotes = countExpiringQuotes(
      (openRequests.data ?? []) as Array<{ created_at: string }>,
      hours,
      currentTimestamp(),
    );
  } catch {
    expiringQuotes = null;
  }

  const guard = evaluatePublishGuard(settingsRows);
  const jobs = (activeJobs.data ?? []) as Array<{
    id: string;
    plan_id: string | null;
    status: string;
    progress: number;
    updated_at: string;
  }>;

  const cards = [
    {
      label: "New requests",
      value: String(newRequests.count ?? 0),
      href: "/requests?status=new",
      hint: "Waiting for the owner to start booking.",
    },
    {
      label: "Problems to resolve",
      value: String(problemRequests.count ?? 0),
      href: "/requests?status=problem",
      hint: "Requests flagged with a booking problem.",
    },
    {
      label: "Expiring / expired quotes (24h)",
      value: expiringQuotes === null ? "Not available" : String(expiringQuotes),
      href: "/requests",
      hint: "Quotes whose validity window ends within 24 hours or has passed.",
    },
    {
      label: "Unreviewed pricing settings",
      value: guard.unreviewedKeys.length === 0 && guard.allowed ? "0" : String(guard.unreviewedKeys.length),
      href: "/settings",
      hint: "Publishing stays blocked until every pricing setting is reviewed.",
    },
  ];

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="What needs the owner's attention right now."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Link key={card.label} href={card.href} className="block">
            <Card className="h-full transition-colors hover:border-primary">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{card.label}</p>
              <p className="mt-2 text-3xl font-semibold text-ink">{card.value}</p>
              <p className="mt-1 text-xs text-muted">{card.hint}</p>
            </Card>
          </Link>
        ))}
      </div>

      {!guard.allowed ? (
        <Card className="mt-6 border-danger/40 bg-danger-soft">
          <h2 className="text-lg font-semibold text-danger">Pricing settings not reviewed</h2>
          <p className="mt-1 text-sm text-danger">
            {guard.reason} — the Publish button will be refused on the server until every pricing
            setting has been reviewed.
          </p>
          <p className="mt-2 text-sm">
            <Link href="/settings" className="font-semibold text-danger underline">
              Review settings
            </Link>
          </p>
        </Card>
      ) : null}

      <h2 className="mt-8 mb-3 text-xl font-semibold text-ink">Active planner jobs</h2>
      {jobs.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">No planner jobs are queued or running.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <Card key={job.id} className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Link
                  href={job.plan_id ? `/plans/${job.plan_id}` : "/plans"}
                  className="font-semibold text-primary underline"
                >
                  Plan {job.plan_id ? job.plan_id.slice(0, 8) : "unknown"}
                </Link>
                <p className="mt-1 text-xs text-muted">
                  {humanize(job.status)} · updated {formatDateTime(job.updated_at)}
                </p>
              </div>
              <div className="w-full sm:w-64">
                <div
                  role="progressbar"
                  aria-label="Job progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={job.progress}
                  className="h-2.5 overflow-hidden rounded-pill bg-primary-soft"
                >
                  <div className="h-full bg-primary" style={{ width: `${job.progress}%` }} />
                </div>
                <p className="mt-1 text-right text-xs text-muted">{job.progress}%</p>
              </div>
              <Badge tone="amber">{humanize(job.status)}</Badge>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
