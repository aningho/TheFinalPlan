/*
 * Pure authorization predicates mirrored by the SQL RLS policies. Kept here so
 * the server checks and the tests agree on the same rules.
 */
export type ProfileGate = { role?: string | null; aal?: string | null } | null | undefined;

/** Admin work requires role 'admin' AND an MFA-assured (aal2) session. */
export function isAdminWithMfa(profile: ProfileGate): boolean {
  return Boolean(profile && profile.role === "admin" && profile.aal === "aal2");
}

/**
 * Server-side admin gate. Role 'admin' is always required. MFA (aal2) is
 * required unless the deployment explicitly sets ADMIN_REQUIRE_MFA=false for a
 * temporary period; the default is strict.
 */
export function canAccessAdmin(input: {
  role?: string | null;
  aal?: string | null;
  requireMfa?: boolean;
}): boolean {
  if (input.role !== "admin") return false;
  if (input.requireMfa === false) return true;
  return input.aal === "aal2";
}

/** Reads the ADMIN_REQUIRE_MFA flag; anything other than explicit "false" means true. */
export function mfaRequiredFromEnv(value: string | undefined): boolean {
  return (value ?? "").trim().toLowerCase() !== "false";
}

/** Customers may cancel their own request only while it is still 'new'. */
export function canCancelBookingRequest(input: {
  status: string;
  isOwner: boolean;
}): boolean {
  return input.isOwner && input.status === "new";
}

/** Published plans are visible to everyone; drafts only to admins. */
export function canReadPlan(input: { status: string; isAdmin: boolean }): boolean {
  return input.isAdmin || input.status === "published";
}

/** Public settings are readable by anyone; everything else is admin-only. */
export function canReadSetting(input: { isPublic: boolean; isAdmin: boolean }): boolean {
  return input.isAdmin || input.isPublic;
}

/** Users may only read their own carts, requests and profile rows. */
export function canAccessOwnedRow(input: { ownerId: string; userId: string | null }): boolean {
  return Boolean(input.userId) && input.ownerId === input.userId;
}

/** A user may not change their own role. */
export function canChangeRole(input: { isAdminWithMfa: boolean }): boolean {
  return input.isAdminWithMfa;
}
