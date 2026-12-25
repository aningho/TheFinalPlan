/*
 * Site footer with the required attributions: Google Maps place data,
 * Exchange Rate API, and Open-Meteo only when weather is enabled.
 */
import Link from "next/link";
import { BRAND } from "@tripbroker/core";

export function SiteFooter() {
  const weatherEnabled = (process.env.WEATHER_ENABLED ?? "").trim().toLowerCase() === "true";
  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-sm text-muted sm:grid-cols-2">
        <div>
          <p className="font-semibold text-ink">{BRAND.name}</p>
          <p className="mt-1">{BRAND.tagline}</p>
          <p className="mt-2">
            Contact:{" "}
            <a className="text-primary underline" href={`mailto:${BRAND.supportEmail}`}>
              {BRAND.supportEmail}
            </a>
          </p>
        </div>
        <div className="space-y-1">
          <p>
            <Link href="/privacy" className="text-primary underline">
              Privacy
            </Link>{" "}
            ·{" "}
            <Link href="/terms" className="text-primary underline">
              Terms
            </Link>{" "}
            ·{" "}
            <Link href="/contact" className="text-primary underline">
              Contact
            </Link>
          </p>
          <p>Place data from Google Maps.</p>
          <p>
            <a
              href="https://www.exchangerate-api.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline"
            >
              Rates By Exchange Rate API
            </a>
          </p>
          {weatherEnabled ? <p>Weather data by Open-Meteo.com (CC BY 4.0)</p> : null}
        </div>
      </div>
    </footer>
  );
}
