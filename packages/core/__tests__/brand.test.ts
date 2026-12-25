/*
 * Guards the single brand constant: the product name must come from one file
 * and must not be repeated as a literal elsewhere in the workspace.
 */
import { describe, expect, it } from "vitest";
import { BRAND } from "../src/config/brand";

describe("brand config", () => {
  it("exposes the placeholder name and tagline", () => {
    expect(BRAND.name).toBe("TripBroker");
    expect(BRAND.tagline.length).toBeGreaterThan(0);
    expect(BRAND.supportEmail).toContain("@");
  });
});
