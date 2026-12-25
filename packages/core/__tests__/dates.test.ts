/*
 * Date helper tests used by pricing and planner determinism checks.
 */
import { describe, expect, it } from "vitest";
import { addDays, daysBetween, formatISODate, parseISODate } from "../src/utils/dates";

describe("date helpers", () => {
  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("counts whole days between ISO dates", () => {
    expect(daysBetween("2026-01-01", "2026-01-08")).toBe(7);
    expect(daysBetween("2026-01-08", "2026-01-01")).toBe(-7);
  });

  it("rejects malformed dates", () => {
    expect(() => parseISODate("08/01/2026")).toThrow();
    expect(formatISODate(parseISODate("2026-05-09"))).toBe("2026-05-09");
  });
});
