/*
 * Supplier link builder tests, including every URL template in seed.sql.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  buildSampleSupplierLink,
  buildSupplierLink,
  sampleLinkParams,
  SupplierLinkError,
  templatePlaceholders,
} from "../src/links/build-supplier-link";

const seedPath = fileURLToPath(new URL("../../../supabase/seed.sql", import.meta.url));
const seedSql = readFileSync(seedPath, "utf8");
const seededTemplates = [...seedSql.matchAll(/'(https:\/\/[^']*\{[^']*)'/g)].map((match) => match[1]);

describe("supplier link builder", () => {
  it("lists placeholders sorted and unique", () => {
    expect(templatePlaceholders("https://x.test/?x={a2}&y={from}&z={from}&w={to}")).toEqual([
      "a2",
      "from",
      "to",
    ]);
  });

  it("URL-encodes values and leaves no braces behind", () => {
    const url = buildSupplierLink(
      "https://example.com/search?city={city}&checkin={checkin}",
      { city: "Ho Chi Minh City", checkin: "2026-12-25" },
    );
    expect(url).toBe("https://example.com/search?city=Ho%20Chi%20Minh%20City&checkin=2026-12-25");
    expect(url).not.toMatch(/[{}]/);
  });

  it("throws when a placeholder value is missing or empty", () => {
    expect(() =>
      buildSupplierLink("https://example.com/?city={city}&date={date}", { city: "X" }),
    ).toThrow(SupplierLinkError);
    expect(() =>
      buildSupplierLink("https://example.com/?city={city}", { city: "   " }),
    ).toThrow(SupplierLinkError);
  });

  it("rejects non-https and malformed templates", () => {
    expect(() =>
      buildSupplierLink("http://example.com/?city={city}", { city: "X" }),
    ).toThrow(SupplierLinkError);
    expect(() =>
      buildSupplierLink("https://example.com/?city={city", { city: "X" }),
    ).toThrow(SupplierLinkError);
    expect(() => buildSupplierLink("https://example.com/static", {})).toThrow(SupplierLinkError);
  });

  it("builds a sample link with the known sample parameters", () => {
    const url = buildSampleSupplierLink(
      "https://example.com/?from={from}&to={to}&date={date}&hotel={hotel_name}",
      "2026-12-25",
    );
    expect(url).toContain("2027-01-24");
    expect(url).not.toMatch(/[{}]/);
    expect(sampleLinkParams("2026-12-25").adults).toBe("2");
  });

  it("fills every seeded template without leaving any placeholder", () => {
    const allowed = new Set([
      "checkin",
      "checkout",
      "adults",
      "rooms",
      "hotel_name",
      "city",
      "from",
      "to",
      "date",
    ]);
    expect(seededTemplates.length).toBeGreaterThanOrEqual(8);
    for (const template of seededTemplates) {
      for (const name of templatePlaceholders(template)) {
        expect(allowed.has(name)).toBe(true);
      }
      const url = buildSampleSupplierLink(template, "2026-12-25");
      expect(url.startsWith("https://")).toBe(true);
      expect(url).not.toMatch(/[{}]/);
    }
  });
});
