/*
 * Choose-a-new-password page reached from the recovery email link.
 */
import { ResetPasswordForm } from "@/components/AuthForms";

export default function ResetPasswordPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="text-3xl font-semibold text-ink">Choose a new password</h1>
      <p className="mt-2 text-sm text-muted">Enter and confirm your new password below.</p>
      <div className="mt-6">
        <ResetPasswordForm />
      </div>
    </main>
  );
}
