"use client";

/*
 * Per-item "Open prefilled page": chooses a supplier template for the item's
 * category, fills it with buildSupplierLink, warns when the template has not
 * been verified, and opens the resulting page in a new tab.
 */
import { useMemo, useState } from "react";
import {
  buildSupplierLink,
  isTemplateVerified,
  type SupplierTemplate,
} from "@tripbroker/core";
import { Alert, Select } from "@tripbroker/ui";

export function PrefilledLinkPanel({
  templates,
  params,
}: {
  templates: SupplierTemplate[];
  params: Record<string, string | number | null | undefined>;
}) {
  const [selectedId, setSelectedId] = useState(templates[0]?.id ?? "");
  const template = templates.find((entry) => entry.id === selectedId) ?? templates[0] ?? null;

  const built = useMemo(() => {
    if (!template) return null;
    try {
      return { url: buildSupplierLink(template.url_template, params), error: null as string | null };
    } catch (error) {
      return {
        url: null,
        error: error instanceof Error ? error.message : "Could not build the supplier link.",
      };
    }
  }, [template, params]);

  if (templates.length === 0) {
    return (
      <Alert tone="warning">
        No supplier link template for this category yet. Add one in Settings first.
      </Alert>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-56 flex-1">
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
            Supplier template
          </label>
          <Select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
            {templates.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.supplier} ({entry.category}){entry.verified_on ? "" : " — unverified"}
              </option>
            ))}
          </Select>
        </div>
        {built?.url ? (
          <a
            href={built.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-touch items-center rounded-pill border border-primary bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            Open prefilled page
          </a>
        ) : null}
      </div>
      {template && !isTemplateVerified(template) ? (
        <Alert tone="warning">
          This template is unverified. Test the link in Settings before relying on the prefilled
          page.
        </Alert>
      ) : null}
      {built?.error ? <Alert tone="danger">{built.error}</Alert> : null}
    </div>
  );
}
