/*
 * Usage admin: request counts and cost estimates per provider from usage_log.
 */
import { Card, PageHeader } from "@tripbroker/ui";
import { requireAdminPage } from "@/lib/auth";
import { formatDateTime, humanize } from "@/lib/display";

export const dynamic = "force-dynamic";

type UsageRow = {
  id: string;
  provider: string;
  units: number | string;
  cost_estimate: number | string | null;
  meta: unknown;
  at: string;
};

type Aggregate = {
  provider: string;
  calls: number;
  units: number;
  cost: number | null;
  lastAt: string;
};

export default async function AdminUsagePage() {
  const ctx = await requireAdminPage();
  const { data } = await ctx.admin
    .from("usage_log")
    .select("id, provider, units, cost_estimate, meta, at")
    .order("at", { ascending: false })
    .limit(2000);
  const rows = (data ?? []) as UsageRow[];

  const aggregates = new Map<string, Aggregate>();
  for (const row of rows) {
    const current = aggregates.get(row.provider) ?? {
      provider: row.provider,
      calls: 0,
      units: 0,
      cost: null,
      lastAt: row.at,
    };
    current.calls += 1;
    current.units += Number(row.units) || 0;
    if (row.cost_estimate !== null && row.cost_estimate !== undefined) {
      current.cost = (current.cost ?? 0) + Number(row.cost_estimate);
    }
    if (row.at > current.lastAt) current.lastAt = row.at;
    aggregates.set(row.provider, current);
  }
  const summary = [...aggregates.values()].sort((a, b) => b.calls - a.calls);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usage"
        description="Provider request counts recorded by the adapters. Cost estimates appear only when a provider records one — otherwise they are shown as Not available."
      />
      {summary.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">No provider usage has been recorded yet.</p>
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Calls</th>
                <th className="px-4 py-3">Units</th>
                <th className="px-4 py-3">Cost estimate</th>
                <th className="px-4 py-3">Last call</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((entry) => (
                <tr key={entry.provider} className="border-b border-line/60 last:border-b-0">
                  <td className="px-4 py-3 font-medium">{humanize(entry.provider)}</td>
                  <td className="px-4 py-3">{entry.calls}</td>
                  <td className="px-4 py-3">{entry.units}</td>
                  <td className="px-4 py-3">
                    {entry.cost === null
                      ? "Not available"
                      : new Intl.NumberFormat("en-IN", {
                          style: "currency",
                          currency: "INR",
                          maximumFractionDigits: 4,
                        }).format(entry.cost)}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{formatDateTime(entry.lastAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Card className="space-y-2">
        <h2 className="text-lg font-semibold text-ink">Recent recorded calls</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">Nothing recorded yet.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {rows.slice(0, 25).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 py-1 last:border-b-0">
                <span>
                  <span className="font-medium">{humanize(row.provider)}</span> · units {row.units}
                  {row.meta ? (
                    <code className="ml-2 rounded bg-background px-1 py-0.5">
                      {JSON.stringify(row.meta).slice(0, 120)}
                    </code>
                  ) : null}
                </span>
                <span className="text-muted">{formatDateTime(row.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
