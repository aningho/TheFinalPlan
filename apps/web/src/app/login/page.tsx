/*
 * Sign-in page (Supabase email + password). Validates the next path before
 * handing it to the client form.
 */
import Link from "next/link";
import { safeNextPath } from "@tripbroker/core";
import { LoginForm } from "@/components/AuthForms";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="text-3xl font-semibold text-ink">Sign in</h1>
      <p className="mt-2 text-sm text-muted">
        Sign in to add plans to your cart, send booking requests and see vouchers.
      </p>
      <div className="mt-6">
        <LoginForm next={safeNextPath(next, "/")} />
      </div>
      <p className="mt-4 text-xs text-muted">
        <Link href="/" className="text-primary underline">
          Back to plans
        </Link>
      </p>
    </main>
  );
}
