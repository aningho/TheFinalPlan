/*
 * Source tags are the core idea of TripBroker: every money, hours, rating,
 * weather or link value says where it came from. A web value is never live.
 */
import { z } from "zod";

export const sourceTagSchema = z.enum(["live", "web", "estimate"]);
export type SourceTag = z.infer<typeof sourceTagSchema>;

export type Tagged<T> = {
  value: T;
  source: SourceTag;
  fetched_at?: string | null;
  source_url?: string | null;
  needs_verification?: boolean;
  reason?: string | null;
};

/** Builds a Zod schema for a tagged value wrapping any inner schema. */
export function taggedSchema<T extends z.ZodType>(inner: T) {
  return z.object({
    value: inner,
    source: sourceTagSchema,
    fetched_at: z.string().nullable().optional(),
    source_url: z.string().nullable().optional(),
    needs_verification: z.boolean().optional(),
    reason: z.string().nullable().optional(),
  });
}

export const taggedNumberSchema = taggedSchema(z.number());
export const taggedMoneySchema = taggedSchema(z.number().nonnegative()).extend({
  currency: z.string().length(3),
});
export type TaggedMoney = z.infer<typeof taggedMoneySchema>;

/** A value from an official API call; always records when it was fetched. */
export function tagLive<T>(value: T, fetchedAt: string = new Date().toISOString()): Tagged<T> {
  return { value, source: "live", fetched_at: fetchedAt };
}

/** A value found on the web: needs a source URL and must stay unverified. */
export function tagWeb<T>(
  value: T,
  sourceUrl: string,
  fetchedAt: string = new Date().toISOString(),
): Tagged<T> {
  return {
    value,
    source: "web",
    source_url: sourceUrl,
    fetched_at: fetchedAt,
    needs_verification: true,
  };
}

/** A value computed from editable settings; always explains the estimate. */
export function tagEstimate<T>(value: T, reason: string): Tagged<T> {
  return { value, source: "estimate", reason };
}

const SOURCE_RANK: Record<SourceTag, number> = { live: 0, web: 1, estimate: 2 };

/**
 * Combines several tagged inputs into an aggregate value. The weakest source
 * wins (estimate beats web beats live), so a total is never called live when
 * any part came from the web or an estimate.
 */
export function combineTags<T>(parts: Tagged<unknown>[], value: T): Tagged<T> {
  if (parts.length === 0) return tagEstimate(value, "No source information");
  const worst = parts.reduce((current, candidate) =>
    SOURCE_RANK[candidate.source] > SOURCE_RANK[current.source] ? candidate : current,
  );
  const base: Tagged<T> = {
    value,
    source: worst.source,
    fetched_at: worst.fetched_at ?? null,
    source_url: worst.source_url ?? null,
    needs_verification: worst.source === "web" ? true : parts.some((p) => p.needs_verification),
    reason: worst.source === "estimate" ? worst.reason || "Estimated from settings" : null,
  };
  return base;
}

/** True only for values fetched from an official API. */
export function isLiveTagged(value: Tagged<unknown>): boolean {
  return value.source === "live" && value.needs_verification !== true;
}

/** The badge label for a source tag. */
export function tagLabel(source: SourceTag): string {
  if (source === "live") return "Live";
  if (source === "web") return "Web";
  return "Estimate";
}

/** Tooltip text explaining what a badge means. */
export function tagTooltip(value: Tagged<unknown>): string {
  if (value.source === "live") {
    return value.fetched_at
      ? `From an official API, fetched ${value.fetched_at}.`
      : "From an official API.";
  }
  if (value.source === "web") {
    return `Found on the web${value.source_url ? ` (${value.source_url})` : ""}. Needs verification before booking.`;
  }
  return `Computed from editable settings: ${value.reason || "no reason given"}.`;
}

/** Throws when a tagged value breaks the source rules (web must look web). */
export function assertTagInvariants(value: Tagged<unknown>): void {
  if (value.source === "web") {
    if (!value.source_url) throw new Error("Web-tagged value is missing source_url");
    if (value.needs_verification !== true) {
      throw new Error("Web-tagged value must set needs_verification = true");
    }
  }
  if (value.source === "estimate" && !value.reason) {
    throw new Error("Estimate-tagged value is missing a reason");
  }
  if (value.source === "live" && value.needs_verification === true) {
    throw new Error("Live-tagged value cannot need verification");
  }
}
