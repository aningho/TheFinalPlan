/*
 * Typed readers for the editable settings map. Throws SettingError when a
 * required setting is missing or invalid — no numeric fallback is invented.
 */
import { z } from "zod";
import type { SettingsMap } from "../schemas/booking";
import type { PlanMode, TransferMode } from "../schemas/plan";

export class SettingError extends Error {
  key: string;

  constructor(key: string, message: string) {
    super(message);
    this.name = "SettingError";
    this.key = key;
  }
}

const numberSchema = z.preprocess((value) => {
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return value;
}, z.number().finite());

function fail(key: string): never {
  throw new SettingError(key, `Missing or invalid setting: ${key}`);
}

export function readNumberSetting(settings: SettingsMap, key: string): number {
  const parsed = numberSchema.safeParse(settings[key]);
  if (!parsed.success) fail(key);
  return parsed.data;
}

export function readStringSetting(settings: SettingsMap, key: string): string {
  const parsed = z.string().min(1).safeParse(settings[key]);
  if (!parsed.success) fail(key);
  return parsed.data;
}

function readRecord(settings: SettingsMap, key: string): Record<string, unknown> {
  const raw = settings[key];
  const parsed = z.record(z.string(), z.unknown()).safeParse(raw);
  if (!parsed.success) fail(key);
  return parsed.data;
}

/** Reads a by-mode number object such as hotel_nightly_estimate[mode]. */
export function readModeNumberSetting(settings: SettingsMap, key: string, mode: PlanMode): number {
  const record = readRecord(settings, key);
  const parsed = numberSchema.safeParse(record[mode]);
  if (!parsed.success) fail(key);
  return parsed.data;
}

/** Reads a by-mode, by-key number object such as intercity_transfer_cost_per_km. */
export function readModeMapSetting(
  settings: SettingsMap,
  key: string,
  mode: PlanMode,
): Record<string, number> {
  const record = readRecord(settings, key);
  const nested = z.record(z.string(), z.unknown()).safeParse(record[mode]);
  if (!nested.success) fail(key);
  const output: Record<string, number> = {};
  for (const [name, value] of Object.entries(nested.data)) {
    const parsed = numberSchema.safeParse(value);
    if (parsed.success) output[name] = parsed.data;
  }
  return output;
}

/** Reads a flat string-keyed number map such as local_transport_per_day. */
export function readNumberMapSetting(settings: SettingsMap, key: string): Record<string, number> {
  const record = readRecord(settings, key);
  const output: Record<string, number> = {};
  for (const [name, value] of Object.entries(record)) {
    const parsed = numberSchema.safeParse(value);
    if (parsed.success) output[name] = parsed.data;
  }
  return output;
}

/** Reads a nested by-mode, by-key number object such as meal_cost_estimate. */
export function readModeMealSetting(
  settings: SettingsMap,
  key: string,
  mode: PlanMode,
  meal: string,
): number {
  const record = readRecord(settings, key);
  const byMode = z.record(z.string(), z.unknown()).safeParse(record[mode]);
  if (!byMode.success) fail(key);
  const parsed = numberSchema.safeParse(byMode.data[meal]);
  if (!parsed.success) fail(key);
  return parsed.data;
}

/** Reads a string map such as meal_slot_times. */
export function readStringMapSetting(settings: SettingsMap, key: string): Record<string, string> {
  const record = readRecord(settings, key);
  const output: Record<string, string> = {};
  for (const [name, value] of Object.entries(record)) {
    if (typeof value === "string") output[name] = value;
  }
  return output;
}

const thresholdSchema = z.array(
  z.object({ mode: z.enum(["car", "bus", "train", "flight"]), max_km: z.number().positive() }),
);

export type TransferThreshold = { mode: TransferMode; max_km: number };

export function readTransferThresholds(settings: SettingsMap): TransferThreshold[] {
  const raw = settings["transfer_mode_thresholds"];
  const parsed = thresholdSchema.safeParse(raw);
  if (!parsed.success) fail("transfer_mode_thresholds");
  return parsed.data;
}

/** Reads a by-duration number such as plan_hub_count["9"]. */
export function readDurationSetting(settings: SettingsMap, key: string, durationDays: number): number {
  const record = readRecord(settings, key);
  const parsed = numberSchema.safeParse(record[String(durationDays)]);
  if (!parsed.success) fail(key);
  return parsed.data;
}

export function readStringArraySetting(settings: SettingsMap, key: string): string[] {
  const parsed = z.array(z.string()).safeParse(settings[key]);
  if (!parsed.success) fail(key);
  return parsed.data;
}
