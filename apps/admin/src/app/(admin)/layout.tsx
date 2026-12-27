/*
 * Guarded admin shell. Runs the server-side role + aal2 check before rendering
 * any admin page, shows the navigation links, and displays the red banner while
 * any pricing setting is unreviewed.
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { BRAND, hasUnreviewedPricing } from "@tripbroker/core";
import { getSettingsRows } from "@tripbroker/db";
import { requireAdminPage } from "@/lib/auth";
import { SignOutButton } from "@/components/SignOutButton";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/requests", label: "Requests" },
  { href: "/plans", label: "Plans" },
  { href: "/destinations", label: "Destinations" },
  { href: "/settings", label: "Settings" },
  { href: "/usage", label: "Usage" },
  { href: "/audit", label: "Audit" },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const ctx = await requireAdminPage();
  const settingsRows = await getSettingsRows(ctx.admin);
  const showBanner = hasUnreviewedPricing(settingsRows);

  return (
    <div className="min-h-svh bg-background">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="text-lg font-semibold text-ink">
            {BRAND.name} <span className="text-sm font-normal text-muted">Admin</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted sm:inline">{ctx.email ?? ctx.fullName}</span>
            <SignOutButton />
          </div>
        </div>
        <nav
          aria-label="Admin sections"
          className="mx-auto flex max-w-6xl flex-wrap gap-1 px-4 pb-2 text-sm"
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex min-h-touch items-center rounded-lg px-3 font-medium text-muted transition-colors hover:bg-primary-soft hover:text-primary"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        {ctx.mfaDisabled ? (
          <div className="border-b border-accent/50 bg-accent-soft text-accent-ink">
            <div className="mx-auto max-w-6xl px-4 py-2 text-sm">
              <strong>Temporary mode: two-step verification (MFA) is off.</strong> Anyone with the
              admin password has full access. Set <code>ADMIN_REQUIRE_MFA=true</code> and enrol TOTP
              at <Link href="/mfa" className="underline">/mfa</Link> before production.
            </div>
          </div>
        ) : null}
        {showBanner ? (
          <div className="bg-danger text-white">
            <div className="mx-auto max-w-6xl px-4 py-2 text-sm">
              <strong>Pricing settings not reviewed.</strong> Publishing is blocked until every
              pricing setting is marked reviewed.{" "}
              <Link href="/settings" className="underline">
                Go to settings
              </Link>
            </div>
          </div>
        ) : null}
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
