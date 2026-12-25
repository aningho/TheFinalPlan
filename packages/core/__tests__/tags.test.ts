/*
 * Source-tag rules: a web value must never be labelled or treated as live.
 */
import { describe, expect, it } from "vitest";
import {
  assertTagInvariants,
  combineTags,
  isLiveTagged,
  tagEstimate,
  tagLabel,
  tagLive,
  tagTooltip,
  tagWeb,
} from "../src/schemas/tags";

describe("source tags", () => {
  it("marks web values as needing verification with a source URL", () => {
    const value = tagWeb(1200, "https://example.com/price");
    expect(value.source).toBe("web");
    expect(value.needs_verification).toBe(true);
    expect(value.source_url).toBe("https://example.com/price");
    expect(isLiveTagged(value)).toBe(false);
    expect(tagLabel(value.source)).toBe("Web");
    expect(tagTooltip(value)).toMatch(/verif/i);
  });

  it("never treats a web value as live", () => {
    const web = tagWeb(500, "https://example.com");
    expect(isLiveTagged(web)).toBe(false);
    const combined = combineTags([tagLive(100), web], 600);
    expect(combined.source).toBe("web");
    expect(combined.needs_verification).toBe(true);
    expect(isLiveTagged(combined)).toBe(false);
  });

  it("prefers estimate when any input is an estimate", () => {
    const combined = combineTags(
      [tagLive(100), tagWeb(200, "https://example.com"), tagEstimate(300, "fallback rate")],
      600,
    );
    expect(combined.source).toBe("estimate");
    expect(combined.reason).toBe("fallback rate");
    expect(tagLabel(combined.source)).toBe("Estimate");
  });

  it("keeps live only when every input is live", () => {
    const combined = combineTags([tagLive(100), tagLive(200)], 300);
    expect(combined.source).toBe("live");
    expect(isLiveTagged(combined)).toBe(true);
  });

  it("rejects broken web tags and estimates without a reason", () => {
    expect(() =>
      assertTagInvariants({ value: 1, source: "web", needs_verification: true }),
    ).toThrow();
    expect(() =>
      assertTagInvariants({ value: 1, source: "web", source_url: "https://x.test" }),
    ).toThrow();
    expect(() => assertTagInvariants({ value: 1, source: "estimate" })).toThrow();
    expect(() =>
      assertTagInvariants(tagEstimate(1, "daily rate setting")),
    ).not.toThrow();
    expect(() =>
      assertTagInvariants(tagWeb(1, "https://example.com")),
    ).not.toThrow();
  });
});
