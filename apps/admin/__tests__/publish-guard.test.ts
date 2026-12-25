/*
 * Unit test for the admin publish-guard decision used by publishPlanAction:
 * publishing fails server-side while any pricing setting is unreviewed.
 */
import { describe, expect, it } from "vitest";
import type { SettingRecord } from "@tripbroker/core";
import { decidePublish } from "../src/lib/publish-decision";

const reviewedAt = "2026-12-20T00:00:00.000Z";

function setting(key: string, overrides: Partial<SettingRecord> = {}): SettingRecord {
  return { key, value: 1, category: "pricing", reviewed_at: null, ...overrides };
}

describe("admin publish decision", () => {
  it("blocks publish while seeded pricing settings are unreviewed", () => {
    const result = decidePublish({
      planStatus: "draft",
      settings: [setting("safety_buffer_pct"), setting("service_fee_inr")],
    });
    expect(result.allowed).toBe(false);
    expect(result.message).toContain("not reviewed");
  });

  it("allows publish once every pricing setting is reviewed", () => {
    const result = decidePublish({
      planStatus: "draft",
      settings: [
        setting("safety_buffer_pct", { reviewed_at: reviewedAt }),
        setting("service_fee_inr", { reviewed_at: reviewedAt }),
        setting("places_cache_ttl_hours", { category: "places", reviewed_at: null }),
      ],
    });
    expect(result.allowed).toBe(true);
  });

  it("refuses already-published and archived versions", () => {
    const settings = [setting("safety_buffer_pct", { reviewed_at: reviewedAt })];
    expect(decidePublish({ planStatus: "published", settings }).allowed).toBe(false);
    expect(decidePublish({ planStatus: "archived", settings }).allowed).toBe(false);
  });
});
