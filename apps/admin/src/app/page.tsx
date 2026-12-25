import { BRAND } from "@tripbroker/core";

// Placeholder admin entry; the authenticated admin console arrives in Phase 5.
export default function AdminHomePage() {
  return (
    <main className="mx-auto flex min-h-svh max-w-2xl flex-col justify-center px-6">
      <p className="text-sm font-semibold uppercase tracking-wide text-primary">
        {BRAND.name} Admin
      </p>
      <h1 className="mt-2 text-4xl font-semibold text-ink">Owner console</h1>
      <p className="mt-4 text-muted">Sign-in and MFA checks arrive in Phase 5.</p>
    </main>
  );
}
