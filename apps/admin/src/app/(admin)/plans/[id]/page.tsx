/*
 * Plan review page: read the draft itinerary and price breakdown (with source
 * badges), edit title/day text, start/continue generation, publish (blocked
 * server-side until pricing settings are reviewed), or archive.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPlanById } from "@tripbroker/db";
import { Alert, Badge, Card, Input, Label, Money, PageHeader, SourceBadge, Textarea } from "@tripbroker/ui";
import { requireAdminPage } from "@/lib/auth";
import { formatDateTime, humanize, statusTone } from "@/lib/display";
import { ActionForm } from "@/components/ActionForm";
import { GenerateControls, type JobSummary } from "@/components/GenerateControls";
import { publishPlanAction, archivePlanAction, updatePlanTextAction } from "@/app/actions";

export const dynamic = "force-dynamic";

const KIND_LABELS: Record<string, string> = {
  activity: "Activity",
  meal: "Meal",
  transfer: "Transfer",
  hotel: "Hotel",
};

export default async function AdminPlanReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireAdminPage();
  const plan = await getPlanById(ctx.admin, id);
  if (!plan) notFound();

  const { data: jobRow } = await ctx.admin
    .from("plan_jobs")
    .select("id, status, progress, error")
    .eq("plan_id", plan.id)
    .in("status", ["queued", "running"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const activeJob = (jobRow as JobSummary | null) ?? null;
  const editable = plan.status === "draft" || plan.status === "review";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/plans" className="text-sm font-medium text-primary underline">
          ← All plans
        </Link>
      </div>
      <PageHeader
        title={`${plan.destinationName ?? "Destination"} · ${plan.durationDays} days · ${humanize(plan.mode)}`}
        description={`Version ${plan.version} · generated ${formatDateTime(plan.generatedAt)} · published ${formatDateTime(plan.publishedAt)}`}
        actions={
          <>
            <Badge tone={plan.mode === "luxury" ? "navy" : "neutral"}>{humanize(plan.mode)}</Badge>
            <Badge tone={statusTone(plan.status)}>{humanize(plan.status)}</Badge>
          </>
        }
      />

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">Generate / regenerate</h2>
        <p className="text-sm text-muted">
          Generation runs the resumable planner job one step at a time. It always saves a draft and
          never auto-publishes. Regenerating a published or archived plan creates a new draft
          version.
        </p>
        <GenerateControls
          planId={plan.id}
          job={activeJob}
          published={plan.status === "published" || plan.status === "archived"}
        />
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink">Publish controls</h2>
          <div className="flex flex-wrap gap-3">
            <ActionForm
              action={publishPlanAction}
              submitLabel="Publish"
              buttonVariant="primary"
              compact
            >
              <input type="hidden" name="planId" value={plan.id} />
            </ActionForm>
            <ActionForm
              action={archivePlanAction}
              submitLabel="Archive"
              buttonVariant="secondary"
              compact
            >
              <input type="hidden" name="planId" value={plan.id} />
            </ActionForm>
          </div>
        </div>
        <p className="text-xs text-muted">
          Publishing is refused by the server until every pricing setting is marked reviewed in
          Settings.
        </p>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">Price breakdown</h2>
        {plan.priceTemplate ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2">Why / detail</th>
                </tr>
              </thead>
              <tbody>
                {plan.priceTemplate.lines.map((line) => (
                  <tr key={line.category} className="border-b border-line/60">
                    <td className="py-2 pr-3 font-medium">{line.label}</td>
                    <td className="py-2 pr-3">{Money({ amount: line.amount })}</td>
                    <td className="py-2 pr-3">
                      <SourceBadge value={line.amount} />
                    </td>
                    <td className="py-2 text-xs text-muted">
                      {line.amount.reason || line.detail || "—"}
                    </td>
                  </tr>
                ))}
                <tr className="border-b border-line/60">
                  <td className="py-2 pr-3 font-medium">Subtotal</td>
                  <td className="py-2 pr-3">{Money({ amount: plan.priceTemplate.subtotal })}</td>
                  <td className="py-2 pr-3">
                    <SourceBadge value={plan.priceTemplate.subtotal} />
                  </td>
                  <td className="py-2 text-xs text-muted" />
                </tr>
                <tr className="border-b border-line/60">
                  <td className="py-2 pr-3 font-medium">Safety buffer</td>
                  <td className="py-2 pr-3">{Money({ amount: plan.priceTemplate.buffer })}</td>
                  <td className="py-2 pr-3">
                    <SourceBadge value={plan.priceTemplate.buffer} />
                  </td>
                  <td className="py-2 text-xs text-muted">{plan.priceTemplate.buffer.reason}</td>
                </tr>
                <tr className="border-b border-line/60">
                  <td className="py-2 pr-3 font-medium">Service fee</td>
                  <td className="py-2 pr-3">{Money({ amount: plan.priceTemplate.fee })}</td>
                  <td className="py-2 pr-3">
                    <SourceBadge value={plan.priceTemplate.fee} />
                  </td>
                  <td className="py-2 text-xs text-muted">{plan.priceTemplate.fee.reason}</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 text-base font-semibold">Total (1 traveller)</td>
                  <td className="py-2 pr-3 text-base font-semibold">
                    {Money({ amount: plan.priceTemplate.total })}
                  </td>
                  <td className="py-2 pr-3">
                    <SourceBadge value={plan.priceTemplate.total} />
                  </td>
                  <td className="py-2 text-xs text-muted">
                    Valid until {formatDateTime(plan.priceTemplate.valid_until)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <Alert tone="warning">
            No price breakdown yet. Generate the plan to compute the price template.
          </Alert>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">Edit text</h2>
        {editable ? (
          <ActionForm action={updatePlanTextAction} submitLabel="Save plan text">
            <input type="hidden" name="planId" value={plan.id} />
            <div>
              <Label htmlFor="plan-title">Plan title</Label>
              <Input id="plan-title" name="title" defaultValue={plan.title ?? ""} />
            </div>
            <div className="space-y-3">
              {plan.days.map((day) => (
                <div key={day.dayNumber} className="rounded-lg border border-line p-3">
                  <p className="mb-2 text-sm font-semibold text-ink">
                    Day {day.dayNumber} {day.hubName ? `· ${day.hubName}` : ""}
                  </p>
                  <Label htmlFor={`day-title-${day.dayNumber}`}>Title</Label>
                  <Input
                    id={`day-title-${day.dayNumber}`}
                    name={`day_title_${day.dayNumber}`}
                    defaultValue={day.title ?? ""}
                  />
                  <div className="mt-2">
                    <Label htmlFor={`day-summary-${day.dayNumber}`}>Summary</Label>
                    <Textarea
                      id={`day-summary-${day.dayNumber}`}
                      name={`day_summary_${day.dayNumber}`}
                      rows={2}
                      defaultValue={day.summary ?? ""}
                    />
                  </div>
                </div>
              ))}
            </div>
          </ActionForm>
        ) : (
          <Alert tone="info">
            Text editing is locked for {plan.status} versions. Regenerate to create a new draft
            version.
          </Alert>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">Draft itinerary</h2>
        <p className="text-xs text-muted">
          Only place ids and our own labels, times and notes are stored on the plan. Google display
          details are hydrated on the customer site.
        </p>
        {plan.days.map((day) => (
          <div key={day.dayNumber} className="rounded-lg border border-line p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold text-ink">
                Day {day.dayNumber}: {day.title ?? "Untitled"}
              </h3>
              <span className="text-xs text-muted">{day.hubName ?? "No hub"}</span>
            </div>
            {day.summary ? <p className="mt-1 text-sm text-muted">{day.summary}</p> : null}
            {day.items.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No items on this day.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {day.items.map((item, index) => (
                  <li
                    key={item.id ?? `${day.dayNumber}-${index}`}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-md bg-background px-3 py-2 text-sm"
                  >
                    <div>
                      <span className="mr-2 font-mono text-xs text-muted">
                        {item.startTime ?? "--:--"}
                        {item.endTime ? `–${item.endTime}` : ""}
                      </span>
                      <Badge tone="neutral" className="mr-2">
                        {KIND_LABELS[item.kind] ?? item.kind}
                      </Badge>
                      <span className="font-medium text-ink">{item.name}</span>
                      {item.placeId ? (
                        <code className="ml-2 rounded bg-surface px-1 py-0.5 text-[11px] text-muted">
                          {item.placeId}
                        </code>
                      ) : null}
                      {item.notes ? <p className="mt-1 text-xs text-muted">{item.notes}</p> : null}
                    </div>
                    {item.price ? <Money amount={item.price} showBadge /> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Hotels per night</h2>
        {plan.hotelsStay.length === 0 ? (
          <p className="text-sm text-muted">No hotel stays in this draft.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {plan.hotelsStay.map((stay, index) => (
              <li key={stay.id ?? index} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background px-3 py-2">
                <div>
                  <span className="font-medium">{stay.hubName ?? "Hub"}</span> · nights {stay.checkInOffset}–{stay.checkOutOffset}
                  {stay.placeId ? (
                    <code className="ml-2 rounded bg-surface px-1 py-0.5 text-[11px] text-muted">
                      {stay.placeId}
                    </code>
                  ) : null}
                </div>
                {stay.nightlyPrice ? (
                  <Money amount={stay.nightlyPrice} showBadge />
                ) : (
                  <Badge tone="amber">Estimate at quote time</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Inter-city transfers</h2>
        {plan.transfers.length === 0 ? (
          <p className="text-sm text-muted">No inter-city transfers in this draft.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {plan.transfers.map((transfer, index) => (
              <li key={transfer.id ?? index} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background px-3 py-2">
                <div>
                  <span className="font-medium">
                    {transfer.fromHubName ?? "Hub"} → {transfer.toHubName ?? "Hub"}
                  </span>{" "}
                  · {humanize(transfer.mode)}
                  {transfer.distanceKm !== null && transfer.distanceKm !== undefined
                    ? ` · ${transfer.distanceKm} km`
                    : ""}
                  {transfer.durationMinutes !== null && transfer.durationMinutes !== undefined
                    ? ` · ${transfer.durationMinutes} min`
                    : ""}
                </div>
                {transfer.price ? (
                  <Money amount={transfer.price} showBadge />
                ) : (
                  <Badge tone="amber">No price</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
