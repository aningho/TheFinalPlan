/*
 * Small date helpers shared by the pricing engine, planner and UI. All dates
 * are plain YYYY-MM-DD strings so results are deterministic across time zones.
 */
import { isoDateSchema } from "../schemas/plan";

export function parseISODate(value: string): Date {
  const parsed = isoDateSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Invalid date: ${value}`);
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatISODate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Adds calendar days to a YYYY-MM-DD date. */
export function addDays(value: string, days: number): string {
  const date = parseISODate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return formatISODate(date);
}

/** Whole days between two YYYY-MM-DD dates (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}

export function isValidISODate(value: string | null | undefined): value is string {
  return Boolean(value && isoDateSchema.safeParse(value).success);
}
