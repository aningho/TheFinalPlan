/*
 * Settings admin: every setting with a JSON value editor, description, public
 * flag, "Mark reviewed" button, history view, and supplier link templates with
 * TEST LINK + verified date. Editing a value resets its reviewed state.
 */
import { evaluatePublishGuard } from "@tripbroker/core";
import { getSettingsRows, getSupplierTemplates } from "@tripbroker/db";
import { Alert, Badge, Card, Input, Label, PageHeader, Textarea } from "@tripbroker/ui";
import { requireAdminPage } from "@/lib/auth";
import { formatDateTime } from "@/lib/display";
import { ActionForm } from "@/components/ActionForm";
import { TemplateEditor } from "@/components/TemplateEditor";
import { reviewSettingAction, saveSettingAction } from "@/app/actions";

export const dynamic = "force-dynamic";

type HistoryRow = {
  id: string;
  key: string;
  value: unknown;
  changed_at: string;
  reviewed_at: string | null;
};

export default async function AdminSettingsPage() {
  const ctx = await requireAdminPage();
  const [settings, templates, historyResult] = await Promise.all([
    getSettingsRows(ctx.admin),
    getSupplierTemplates(ctx.admin),
    ctx.admin
      .from("settings_history")
      .select("id, key, value, changed_at, reviewed_at")
      .order("changed_at", { ascending: false })
      .limit(50),
  ]);

  const guard = evaluatePublishGuard(settings);
  const history = (historyResult.data ?? []) as HistoryRow[];
  const groupedHistory = new Map<string, HistoryRow[]>();
  for (const entry of history) {
    const list = groupedHistory.get(entry.key) ?? [];
    list.push(entry);
    groupedHistory.set(entry.key, list);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Every value is editable data, seeded unreviewed. Publishing a plan is blocked until every pricing setting has been marked reviewed."
      />

      {guard.allowed ? (
        <Alert tone="success">All pricing settings are reviewed. Publishing is enabled.</Alert>
      ) : (
        <Alert tone="danger">
          {guard.reason ?? "Pricing settings not reviewed."} Publishing stays blocked server-side.
          {guard.unreviewedKeys.length > 0 ? (
            <p className="mt-1 text-xs">Unreviewed: {guard.unreviewedKeys.join(", ")}</p>
          ) : null}
        </Alert>
      )}

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-ink">All settings</h2>
        {settings.map((setting) => {
          const entries = groupedHistory.get(setting.key) ?? [];
          return (
            <Card key={setting.key} className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-mono text-base font-semibold text-ink">{setting.key}</h3>
                  <p className="mt-1 max-w-2xl text-xs text-muted">{setting.description ?? ""}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">{setting.category ?? "other"}</Badge>
                  {setting.is_public ? <Badge tone="neutral">Public</Badge> : null}
                  <Badge tone={setting.reviewed_at ? "teal" : "amber"}>
                    {setting.reviewed_at
                      ? `Reviewed ${formatDateTime(setting.reviewed_at)}`
                      : "Not reviewed"}
                  </Badge>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-[1fr_240px]">
                <ActionForm action={saveSettingAction} submitLabel="Save value">
                  <input type="hidden" name="key" value={setting.key} />
                  <div>
                    <Label htmlFor={`value-${setting.key}`}>Value (JSON)</Label>
                    <Textarea
                      id={`value-${setting.key}`}
                      name="value"
                      rows={3}
                      className="font-mono text-xs"
                      defaultValue={JSON.stringify(setting.value, null, 2)}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor={`description-${setting.key}`}>Description</Label>
                    <Input
                      id={`description-${setting.key}`}
                      name="description"
                      defaultValue={setting.description ?? ""}
                    />
                  </div>
                  <label className="flex min-h-touch items-center gap-2 text-sm text-ink">
                    <input
                      type="checkbox"
                      name="is_public"
                      defaultChecked={Boolean(setting.is_public)}
                    />
                    Public (readable by the user site)
                  </label>
                </ActionForm>

                <div className="space-y-3">
                  <ActionForm
                    action={reviewSettingAction}
                    submitLabel="Mark reviewed"
                    buttonVariant="secondary"
                    compact
                  >
                    <input type="hidden" name="key" value={setting.key} />
                  </ActionForm>
                  <p className="text-xs text-muted">
                    Updated {formatDateTime(setting.updated_at)}
                  </p>
                  {entries.length > 0 ? (
                    <details className="rounded-lg border border-line bg-background p-2 text-xs">
                      <summary className="cursor-pointer font-semibold text-ink">
                        History ({entries.length} saved)
                      </summary>
                      <ul className="mt-2 space-y-2">
                        {entries.map((entry) => (
                          <li key={entry.id} className="border-b border-line/60 pb-1 last:border-b-0">
                            <p className="text-muted">{formatDateTime(entry.changed_at)}</p>
                            <code className="break-all text-[11px]">{JSON.stringify(entry.value)}</code>
                            {entry.reviewed_at ? (
                              <p className="text-success">Reviewed {formatDateTime(entry.reviewed_at)}</p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </div>
              </div>
            </Card>
          );
        })}
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-ink">Supplier link templates</h2>
        <Alert tone="warning">
          Link formats change. Use TEST LINK and confirm the real site fills every placeholder before
          marking a template verified; unverified templates show a warning on request pages.
        </Alert>
        {templates.map((template) => (
          <Card key={template.id} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-ink">
                {template.supplier} <span className="font-normal text-muted">· {template.category}</span>
              </h3>
              <Badge tone={template.verified_on ? "teal" : "amber"}>
                {template.verified_on ? `Verified ${template.verified_on}` : "Unverified"}
              </Badge>
            </div>
            <TemplateEditor template={template} />
          </Card>
        ))}
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-ink">Add a supplier template</h2>
          <TemplateEditor />
        </Card>
      </section>
    </div>
  );
}
