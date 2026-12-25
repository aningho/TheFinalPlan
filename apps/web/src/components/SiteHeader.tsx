/*
 * Site header: brand link, navigation and the client-side auth menu.
 */
import Link from "next/link";
import { BRAND } from "@tripbroker/core";
import { AuthMenu } from "./AuthMenu";

export function SiteHeader() {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="text-xl font-semibold text-primary">
          {BRAND.name}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/#plans"
            className="inline-flex min-h-touch items-center rounded-pill px-3 text-sm font-medium text-ink hover:bg-primary-soft"
          >
            Plans
          </Link>
          <AuthMenu />
        </div>
      </div>
    </header>
  );
}
