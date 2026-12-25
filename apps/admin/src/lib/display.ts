/*
 * Display helpers for the admin pages: dates, status labels and tones.
 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return "Not available";
  return value.slice(0, 10);
}

export function humanize(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** Server-side "now" helper (kept out of component bodies for lint purity). */
export function currentTimestamp(): number {
  return Date.now();
}

export function countExpiringQuotes(
  rows: Array<{ created_at: string }>,
  validityHours: number,
  nowMs: number,
): number {
  const cutoff = nowMs + 24 * 3_600_000;
  return rows.filter((row) => Date.parse(row.created_at) + validityHours * 3_600_000 <= cutoff).length;
}

export function statusTone(status: string): "neutral" | "teal" | "amber" | "danger" | "navy" {
  if (status === "published" || status === "completed" || status === "booked" || status === "paid") {
    return "teal";
  }
  if (status === "problem" || status === "failed" || status === "cancelled") return "danger";
  if (status === "new" || status === "queued" || status === "draft" || status === "unpaid" || status === "in_progress" || status === "running") {
    return "amber";
  }
  if (status === "archived") return "navy";
  return "neutral";
}
