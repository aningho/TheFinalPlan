"use client";

/*
 * Supplier link template editor with a TEST LINK button that builds a sample
 * link from the current textarea value (surfacing unfilled/unsupported
 * placeholders) and a "Mark verified today" action.
 */
import { useActionState, useMemo, useState } from "react";
import { buildSampleSupplierLink, type SupplierTemplate } from "@tripbroker/core";
import { Alert, Button, Input, Label, Textarea } from "@tripbroker/ui";
import { saveSupplierTemplateAction, verifySupplierTemplateAction } from "@/app/actions";
import { IDLE_ACTION_STATE } from "@/lib/action-state";

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function TemplateEditor({ template }: { template?: SupplierTemplate }) {
  const [supplier, setSupplier] = useState(template?.supplier ?? "");
  const [category, setCategory] = useState(template?.category ?? "hotels");
  const [urlTemplate, setUrlTemplate] = useState(template?.url_template ?? "");
  const [notes, setNotes] = useState(template?.notes ?? "");
  const [testError, setTestError] = useState<string | null>(null);
  const [testUrl, setTestUrl] = useState<string | null>(null);
  const [saveState, saveAction, saving] = useActionState(saveSupplierTemplateAction, IDLE_ACTION_STATE);
  const [verifyState, verifyAction, verifying] = useActionState(
    verifySupplierTemplateAction,
    IDLE_ACTION_STATE,
  );

  const verifiedLabel = template?.verified_on
    ? `Verified on ${template.verified_on}`
    : "Not verified";

  const previewNote = useMemo(
    () => (template?.verified_on ? "" : "Unverified templates show a warning to the admin on request pages."),
    [template],
  );

  function testLink() {
    setTestError(null);
    setTestUrl(null);
    try {
      setTestUrl(buildSampleSupplierLink(urlTemplate, todayISO()));
    } catch (error) {
      setTestError(error instanceof Error ? error.message : "Could not build a test link.");
    }
  }

  return (
    <div className="space-y-4">
      <form action={saveAction} className="space-y-3">
        {template?.id ? <input type="hidden" name="id" value={template.id} /> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={`supplier-${template?.id ?? "new"}`}>Supplier</Label>
            <Input
              id={`supplier-${template?.id ?? "new"}`}
              name="supplier"
              required
              value={supplier}
              onChange={(event) => setSupplier(event.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={`category-${template?.id ?? "new"}`}>Category</Label>
            <Input
              id={`category-${template?.id ?? "new"}`}
              name="category"
              required
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            />
          </div>
        </div>
        <div>
          <Label htmlFor={`url-${template?.id ?? "new"}`}>URL template</Label>
          <Textarea
            id={`url-${template?.id ?? "new"}`}
            name="url_template"
            rows={2}
            required
            value={urlTemplate}
            onChange={(event) => setUrlTemplate(event.target.value)}
            placeholder="https://example.com/search?city={city}&checkin={checkin}"
          />
          <p className="mt-1 text-xs text-muted">
            Allowed placeholders: {"{checkin} {checkout} {adults} {rooms} {hotel_name} {city} {from} {to} {date}"}.
          </p>
        </div>
        <div>
          <Label htmlFor={`notes-${template?.id ?? "new"}`}>Notes</Label>
          <Input
            id={`notes-${template?.id ?? "new"}`}
            name="notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : template ? "Save template" : "Add template"}
          </Button>
          <Button type="button" variant="secondary" onClick={testLink}>
            TEST LINK
          </Button>
          {template?.id ? (
            <span className="text-xs font-medium text-muted">{verifiedLabel}</span>
          ) : null}
        </div>
        {saveState.message ? (
          <p className={saveState.ok ? "text-sm text-success" : "text-sm text-danger"}>
            {saveState.message}
          </p>
        ) : null}
      </form>

      {testError ? <Alert tone="danger">Test link failed: {testError}</Alert> : null}
      {testUrl ? (
        <Alert tone="success">
          Test link ready.{" "}
          <a
            href={testUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline"
          >
            Open test link in a new tab
          </a>{" "}
          and confirm the placeholders fill correctly before marking verified.
        </Alert>
      ) : null}

      {template?.id ? (
        <form action={verifyAction} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={template.id} />
          <Button type="submit" variant="secondary" disabled={verifying}>
            {verifying ? "Verifying…" : "Mark verified today"}
          </Button>
          {verifyState.message ? (
            <p className={verifyState.ok ? "text-sm text-success" : "text-sm text-danger"}>
              {verifyState.message}
            </p>
          ) : null}
        </form>
      ) : null}
      {previewNote ? <p className="text-xs text-muted">{previewNote}</p> : null}
    </div>
  );
}
