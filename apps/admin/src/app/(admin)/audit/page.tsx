/*
 * Audit admin: searchable audit_log viewer (actor, action, entity, diff).
 */
import { Badge, Button, Card, Input, PageHeader } from "@tripbroker/ui";
import { requireAdminPage } from "@/lib/auth";
import { formatDateTime } from "@/lib/display";

export const dynamic = "force-dynamic";

type AuditRow = {
  id: string;
  actor: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  diff: unknown;
  at: string;
};

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const ctx = await requireAdminPage();
  const safeQuery = (q ?? "").trim().replace(/[^a-zA-Z0-9 ._@-]/g, "");

  let query = ctx.admin
    .from("audit_log")
    .select("id, actor, action, entity, entity_id, diff, at")
    .order("at", { ascending: false })
    .limit(100);
  if (safeQuery) {
    query = query.or(
      `action.ilike.%${safeQuery}%,entity.ilike.%${safeQuery}%,entity_id.ilike.%${safeQuery}%`,
    );
  }
  const { data } = await query;
  const rows = (data ?? []) as AuditRow[];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit log"
        description="Every admin action and material status change is recorded here."
      />
      <form method="GET" className="flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <label htmlFor="audit-q" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
            Search action, entity or entity id
          </label>
          <Input id="audit-q" name="q" defaultValue={q ?? ""} placeholder="plan.published" />
        </div>
        <Button type="submit">Search</Button>
      </form>

      {rows.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">No audit entries match.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <Card key={row.id} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="teal">{row.action}</Badge>
                  <span className="text-sm text-ink">
                    {row.entity}
                    {row.entity_id ? (
                      <code className="ml-2 rounded bg-background px-1 py-0.5 text-xs text-muted">
                        {row.entity_id}
                      </code>
                    ) : null}
                  </span>
                </div>
                <span className="text-xs text-muted">{formatDateTime(row.at)}</span>
              </div>
              <p className="text-xs text-muted">Actor: {row.actor ?? "system"}</p>
              {row.diff ? (
                <details className="text-xs">
                  <summary className="cursor-pointer font-medium text-ink">Diff</summary>
                  <pre className="mt-1 overflow-x-auto rounded bg-background p-2 text-[11px]">
                    {JSON.stringify(row.diff, null, 2)}
                  </pre>
                </details>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
