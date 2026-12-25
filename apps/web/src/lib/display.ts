/*
 * Display helpers for the user site: dates, status labels and tones.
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

/** Server-side "now" helper, used from server components. */
export function nowIso(): string {
  return new Date().toISOString();
}

export function humanize(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function statusTone(status: string): "neutral" | "teal" | "amber" | "danger" | "navy" {
  if (status === "booked" || status === "completed" || status === "paid") return "teal";
  if (status === "problem" || status === "failed" || status === "cancelled") return "danger";
  if (status === "new" || status === "unpaid" || status === "in_progress") return "amber";
  if (status === "archived") return "navy";
  return "neutral";
}
