import { BRAND } from "@tripbroker/core";

// Minimal placeholder home page; the real TripBroker pages arrive in Phase 6.
export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-svh max-w-2xl flex-col justify-center px-6">
      <p className="text-sm font-semibold uppercase tracking-wide text-primary">
        {BRAND.name}
      </p>
      <h1 className="mt-2 text-4xl font-semibold text-ink">{BRAND.tagline}</h1>
      <p className="mt-4 text-muted">
        Ready-made trips are being set up. The catalogue arrives once plans are published.
      </p>
    </main>
  );
}
