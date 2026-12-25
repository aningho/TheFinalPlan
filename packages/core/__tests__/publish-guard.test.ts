/*
 * Publish guard tests: publishing is blocked until every pricing setting has
 * been reviewed (seeded reviewed_at = null).
 */
import { describe, expect, it } from "vitest";
import {
  assertPublishAllowed,
  evaluatePublishGuard,
  hasUnreviewedPricing,
  PublishBlockedError,
} from "../src/publishing/publish-guard";
import type { SettingRecord } from "../src/schemas/booking";

const reviewedAt = "2026-12-20T00:00:00.000Z";

function setting(overrides: Partial<SettingRecord>): SettingRecord {
  return { key: "setting", value: 1, category: "pricing", reviewed_at: null, ...overrides };
}

describe("publish guard", () => {
  it("blocks while any pricing setting is unreviewed", () => {
    const rows = [
      setting({ key: "safety_buffer_pct", reviewed_at: reviewedAt }),
      setting({ key: "service_fee_inr", reviewed_at: null }),
    ];
    const result = evaluatePublishGuard(rows);
    expect(result.allowed).toBe(false);
    expect(result.unreviewedKeys).toEqual(["service_fee_inr"]);
    expect(hasUnreviewedPricing(rows)).toBe(true);
    expect(() => assertPublishAllowed(rows)).toThrow(PublishBlockedError);
  });

  it("allows publishing once every pricing setting is reviewed", () => {
    const rows = [
      setting({ key: "safety_buffer_pct", reviewed_at: reviewedAt }),
      setting({ key: "service_fee_inr", reviewed_at: reviewedAt }),
      setting({ key: "places_cache_ttl_hours", category: "places", reviewed_at: null }),
    ];
    const result = evaluatePublishGuard(rows);
    expect(result.allowed).toBe(true);
    expect(result.unreviewedKeys).toEqual([]);
    expect(hasUnreviewedPricing(rows)).toBe(false);
    expect(() => assertPublishAllowed(rows)).not.toThrow();
  });

  it("blocks when no pricing settings exist at all", () => {
    const rows = [setting({ key: "places_cache_ttl_hours", category: "places" })];
    const result = evaluatePublishGuard(rows);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("No pricing settings");
  });
});
