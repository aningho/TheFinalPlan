/*
 * 403 page for signed-in users whose profile is not an admin.
 */
import { BRAND } from "@tripbroker/core";
import { Alert } from "@tripbroker/ui";
import { SignOutButton } from "@/components/SignOutButton";

export default function ForbiddenPage() {
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 px-4">
      <h1 className="text-3xl font-semibold text-ink">403 — Not an admin</h1>
      <Alert tone="danger">
        This account does not have the admin role. Admin access also requires two-step
        verification. Signed in to <strong>{BRAND.name}</strong> with the wrong account? Sign out
        and try the owner account.
      </Alert>
      <div>
        <SignOutButton />
      </div>
    </main>
  );
}
