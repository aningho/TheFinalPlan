/*
 * Tests for the pure authorization predicates that mirror the SQL RLS rules.
 */
import { describe, expect, it } from "vitest";
import {
  canAccessAdmin,
  canAccessOwnedRow,
  canCancelBookingRequest,
  canChangeRole,
  canReadPlan,
  canReadSetting,
  isAdminWithMfa,
  mfaRequiredFromEnv,
} from "../src/auth/rls";

describe("RLS helper logic", () => {
  it("requires both admin role and aal2 for admin access", () => {
    expect(isAdminWithMfa({ role: "admin", aal: "aal2" })).toBe(true);
    expect(isAdminWithMfa({ role: "admin", aal: "aal1" })).toBe(false);
    expect(isAdminWithMfa({ role: "user", aal: "aal2" })).toBe(false);
    expect(isAdminWithMfa(null)).toBe(false);
  });

  it("supports a temporary MFA-off mode while still requiring the admin role", () => {
    expect(mfaRequiredFromEnv(undefined)).toBe(true);
    expect(mfaRequiredFromEnv("true")).toBe(true);
    expect(mfaRequiredFromEnv("TRUE")).toBe(true);
    expect(mfaRequiredFromEnv("false")).toBe(false);
    expect(canAccessAdmin({ role: "admin", aal: "aal1", requireMfa: true })).toBe(false);
    expect(canAccessAdmin({ role: "admin", aal: "aal1", requireMfa: false })).toBe(true);
    expect(canAccessAdmin({ role: "admin", aal: "aal2", requireMfa: true })).toBe(true);
    expect(canAccessAdmin({ role: "user", aal: "aal2", requireMfa: false })).toBe(false);
    expect(canAccessAdmin({ role: "user", aal: "aal1", requireMfa: false })).toBe(false);
  });

  it("allows cancellation only for the owner while status is new", () => {
    expect(canCancelBookingRequest({ status: "new", isOwner: true })).toBe(true);
    expect(canCancelBookingRequest({ status: "in_progress", isOwner: true })).toBe(false);
    expect(canCancelBookingRequest({ status: "new", isOwner: false })).toBe(false);
  });

  it("shows plans to everyone only when published, and to admins always", () => {
    expect(canReadPlan({ status: "published", isAdmin: false })).toBe(true);
    expect(canReadPlan({ status: "draft", isAdmin: false })).toBe(false);
    expect(canReadPlan({ status: "draft", isAdmin: true })).toBe(true);
  });

  it("reads public settings for users and all settings for admins", () => {
    expect(canReadSetting({ isPublic: true, isAdmin: false })).toBe(true);
    expect(canReadSetting({ isPublic: false, isAdmin: false })).toBe(false);
    expect(canReadSetting({ isPublic: false, isAdmin: true })).toBe(true);
  });

  it("restricts owned rows to the owner", () => {
    expect(canAccessOwnedRow({ ownerId: "u1", userId: "u1" })).toBe(true);
    expect(canAccessOwnedRow({ ownerId: "u1", userId: "u2" })).toBe(false);
    expect(canAccessOwnedRow({ ownerId: "u1", userId: null })).toBe(false);
  });

  it("allows role changes only for an admin with MFA", () => {
    expect(canChangeRole({ isAdminWithMfa: true })).toBe(true);
    expect(canChangeRole({ isAdminWithMfa: false })).toBe(false);
  });
});
