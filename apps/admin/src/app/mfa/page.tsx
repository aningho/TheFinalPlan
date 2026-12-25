/*
 * Admin MFA page: TOTP enrolment or verification. Requires an authenticated
 * session; the admin layout still blocks access until aal2 is reached.
 */
import { redirect } from "next/navigation";
import { BRAND } from "@tripbroker/core";
import { Alert } from "@tripbroker/ui";
import { MfaClient } from "@/components/MfaClient";
import { getSupabaseServer } from "@/lib/supabase";

export default async function AdminMfaPage() {
  const supabase = await getSupabaseServer();
  if (!supabase) {
    return (
      <main className="mx-auto flex min-h-svh max-w-md items-center px-4">
        <Alert tone="warning">Supabase is not configured for the admin app.</Alert>
      </main>
    );
  }
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-6 px-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">{BRAND.name} Admin</p>
        <h1 className="mt-1 text-3xl font-semibold text-ink">Two-step verification</h1>
      </div>
      <MfaClient />
    </main>
  );
}
