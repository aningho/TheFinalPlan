/*
 * Create-account page (Supabase email + password with confirmation screen when
 * email confirmation is enabled).
 */
import { safeNextPath } from "@tripbroker/core";
import { SignupForm } from "@/components/AuthForms";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="text-3xl font-semibold text-ink">Create an account</h1>
      <p className="mt-2 text-sm text-muted">
        Save travellers, keep a cart and track every booking request in one place.
      </p>
      <div className="mt-6">
        <SignupForm next={safeNextPath(next, "/")} />
      </div>
    </main>
  );
}
