/*
 * Admin login page (outside the guarded admin layout).
 */
import { BRAND, mfaRequiredFromEnv } from "@tripbroker/core";
import { LoginForm } from "@/components/LoginForm";

export default function AdminLoginPage() {
  const mfaRequired = mfaRequiredFromEnv(process.env.ADMIN_REQUIRE_MFA);
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-6 px-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">{BRAND.name} Admin</p>
        <h1 className="mt-1 text-3xl font-semibold text-ink">Owner sign in</h1>
        <p className="mt-2 text-sm text-muted">
          {mfaRequired
            ? "Sign in with your email and password, then confirm the code from your authenticator app."
            : "Sign in with your owner email and password."}
        </p>
      </div>
      <LoginForm />
    </main>
  );
}
