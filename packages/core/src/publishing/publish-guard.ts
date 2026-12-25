/*
 * Publish guard: seeded pricing settings are unreviewed (reviewed_at = null).
 * Publishing a plan is blocked server-side until EVERY pricing setting has been
 * reviewed. The same helper drives the red admin banner.
 */
import type { SettingRecord } from "../schemas/booking";

export type PublishGuardResult = {
  allowed: boolean;
  unreviewedKeys: string[];
  reason: string | null;
};

export class PublishBlockedError extends Error {
  unreviewedKeys: string[];

  constructor(message: string, unreviewedKeys: string[]) {
    super(message);
    this.name = "PublishBlockedError";
    this.unreviewedKeys = unreviewedKeys;
  }
}

export function evaluatePublishGuard(settings: SettingRecord[]): PublishGuardResult {
  const pricing = settings.filter((setting) => setting.category === "pricing");
  if (pricing.length === 0) {
    return {
      allowed: false,
      unreviewedKeys: [],
      reason: "No pricing settings found; seed and review pricing before publishing.",
    };
  }
  const unreviewedKeys = pricing
    .filter((setting) => !setting.reviewed_at)
    .map((setting) => setting.key)
    .sort();
  if (unreviewedKeys.length > 0) {
    return {
      allowed: false,
      unreviewedKeys,
      reason: `Pricing settings not reviewed: ${unreviewedKeys.join(", ")}`,
    };
  }
  return { allowed: true, unreviewedKeys: [], reason: null };
}

/** True while any pricing setting is unreviewed; shows the red admin banner. */
export function hasUnreviewedPricing(settings: SettingRecord[]): boolean {
  const pricing = settings.filter((setting) => setting.category === "pricing");
  return pricing.length === 0 || pricing.some((setting) => !setting.reviewed_at);
}

/** Server-side publish gate: throws PublishBlockedError when blocked. */
export function assertPublishAllowed(settings: SettingRecord[]): void {
  const result = evaluatePublishGuard(settings);
  if (!result.allowed) {
    throw new PublishBlockedError(result.reason ?? "Publishing is blocked", result.unreviewedKeys);
  }
}
