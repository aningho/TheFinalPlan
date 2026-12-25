/*
 * SourceBadge: live = green, web = blue, estimate = amber, each with an
 * accessible tooltip explaining where the value came from. A web value can
 * never render as live because the colour and label come from the tag itself.
 */
import type { SourceTag, Tagged } from "@tripbroker/core";
import { tagLabel, tagTooltip } from "@tripbroker/core";
import { cn } from "../lib/cn";

type BadgeInput = Pick<
  Tagged<unknown>,
  "source" | "source_url" | "fetched_at" | "reason" | "needs_verification"
>;

const STYLES: Record<SourceTag, string> = {
  live: "border-source-live/30 bg-source-live-soft text-source-live",
  web: "border-source-web/30 bg-source-web-soft text-source-web",
  estimate: "border-source-estimate/30 bg-source-estimate-soft text-source-estimate",
};

const FALLBACK_TOOLTIP: Record<SourceTag, string> = {
  live: "From an official API.",
  web: "Found on the web. Needs verification before booking.",
  estimate: "Computed from editable settings.",
};

export function SourceBadge({
  value,
  source,
  className,
}: {
  value?: BadgeInput | null;
  source?: SourceTag;
  className?: string;
}) {
  const tagSource = value?.source ?? source;
  if (!tagSource) return null;
  const tooltip = value ? tagTooltip({ value: null, ...value }) : FALLBACK_TOOLTIP[tagSource];
  return (
    <span
      title={tooltip}
      aria-label={`Source: ${tagLabel(tagSource)}. ${tooltip}`}
      className={cn(
        "inline-flex min-h-6 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight",
        STYLES[tagSource],
        className,
      )}
    >
      {tagLabel(tagSource)}
    </span>
  );
}
