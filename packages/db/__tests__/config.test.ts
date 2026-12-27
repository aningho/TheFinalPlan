/*
 * Tests for the browser-safe Supabase config reader: explicit env maps work,
 * the publishable alias is accepted, and missing values return null.
 */
import { describe, expect, it } from "vitest";
import { getSupabasePublicConfig } from "../src/config";

describe("getSupabasePublicConfig", () => {
  it("reads url + anon key from an env map", () => {
    const config = getSupabasePublicConfig({
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    });
    expect(config).toEqual({ url: "https://example.supabase.co", key: "anon-key" });
  });

  it("accepts the publishable-key alias and trims whitespace", () => {
    const config = getSupabasePublicConfig({
      NEXT_PUBLIC_SUPABASE_URL: " https://example.supabase.co ",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: " sb_publishable_x ",
    });
    expect(config).toEqual({ url: "https://example.supabase.co", key: "sb_publishable_x" });
  });

  it("returns null when either value is missing", () => {
    expect(getSupabasePublicConfig({})).toBeNull();
    expect(
      getSupabasePublicConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co" }),
    ).toBeNull();
  });
});
