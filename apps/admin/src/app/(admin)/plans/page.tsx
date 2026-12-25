/*
 * Plans list: every plan shell and version with its status, latest job and a
 * Generate / Regenerate control that drives the progress bar.
 */
import Link from "next/link";
import { Badge, Card, PageHeader } from "@tripbroker/ui";
import { requireAdminPage } from "@/lib/auth";
import { formatDateTime, humanize, statusTone } from "@/lib/display";
import { GenerateControls, type JobSummary } from "@/components/GenerateControls";

export const dynamic = "force-dynamic";

type PlanListRow = {
  id: string;
  destination_id: string;
  duration_days: number;
  mode: "normal" | "luxury";
  status: string;
  version: number;
  title: string | null;
  generated_at: string | null;
  published_at: string | null;
  destinations?: { name: string } | Array<{ name: string }> | null;
};

function destinationName(row: PlanListRow): string {
  const embedded = row.destinations;
  if (Array.isArray(embedded)) return embedded[0]?.name ?? "Not available";
  return embedded?.name ?? "Not available";
}

export default async function AdminPlansPage() {
  const ctx = await requireAdminPage();
  const admin = ctx.admin;

  const [plansResult, jobsResult] = await Promise.all([
    admin
      .from("plans")
      .select(
        "id, destination_id, duration_days, mode, status, version, title, generated_at, published_at, destinations(name)",
      )
      .order("duration_days")
      .order("mode")
      .order("version", { ascending: false }),
    admin
      .from("plan_jobs")
      .select("id, plan_id, status, progress, error")
      .in("status", ["queued", "running"])
      .order("created_at", { ascending: false }),
  ]);

  const plans = (plansResult.data ?? []) as PlanListRow[];
  const activeJobByPlan = new Map<string, JobSummary>();
  for (const job of (jobsResult.data ?? []) as Array<JobSummary & { plan_id: string | null }>) {
    if (job.plan_id && !activeJobByPlan.has(job.plan_id)) {
      activeJobByPlan.set(job.plan_id, {
        id: job.id,
        status: job.status,
        progress: job.progress,
        error: job.error,
      });
    }
  }

  return (
    <div>
      <PageHeader
        title="Plans"
        description="Six plan shells: 6, 9 and 15 days in Normal and Luxury mode. Generation is a draft-first job; publishing is never automatic."
      />
      {plans.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">
            No plans found. Run `supabase/seed.sql` to create the six plan shells and the destination row.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {plans.map((plan) => (
            <Card key={plan.id} className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-ink">
                    {destinationName(plan)} · {plan.duration_days} days · {humanize(plan.mode)}
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Version {plan.version} · generated {formatDateTime(plan.generated_at)} · published{" "}
                    {formatDateTime(plan.published_at)}
                  </p>
                  {plan.title ? <p className="mt-1 text-sm text-ink">{plan.title}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={plan.mode === "luxury" ? "navy" : "neutral"}>
                    {humanize(plan.mode)}
                  </Badge>
                  <Badge tone={statusTone(plan.status)}>{humanize(plan.status)}</Badge>
                </div>
              </div>
              <GenerateControls
                planId={plan.id}
                job={activeJobByPlan.get(plan.id) ?? null}
                published={plan.status === "published" || plan.status === "archived"}
              />
              <div>
                <Link
                  href={`/plans/${plan.id}`}
                  className="inline-flex min-h-touch items-center rounded-pill border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-primary-soft"
                >
                  Review / edit draft
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
