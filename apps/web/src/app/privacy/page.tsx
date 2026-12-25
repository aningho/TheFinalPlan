/*
 * Draft privacy page — marked DRAFT, not legal advice.
 */
import { BRAND } from "@tripbroker/core";
import { Alert } from "@tripbroker/ui";

export const metadata = { title: "Privacy — draft" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-10">
      <Alert tone="warning">DRAFT - not legal advice</Alert>
      <h1 className="text-3xl font-semibold text-ink">Privacy</h1>
      <p className="text-sm text-muted">
        This is a working draft for {BRAND.name}. Have a professional review it before launch.
      </p>
      <section className="space-y-2 text-sm text-ink">
        <h2 className="text-lg font-semibold">What we store</h2>
        <p>
          Account details (email), profile name, phone, saved traveller names, and an optional
          passport number encrypted at rest with AES-256-GCM. Booking requests, traveller details,
          the frozen trip snapshot and vouchers uploaded by the owner.
        </p>
        <h2 className="text-lg font-semibold">How it is used</h2>
        <p>
          Only to prepare and book your trip. The owner (an admin with two-step verification) sees
          traveller details and the decrypted passport number when needed for booking. Passport
          numbers are never logged and never sent to an AI model.
        </p>
        <h2 className="text-lg font-semibold">Service providers</h2>
        <p>
          Supabase (database, auth, storage), Vercel (hosting), Google Places (place display data),
          Tavily (web search for prices), LLM providers for text writing, Exchange Rate API for
          currency conversion, Resend for email, and Open-Meteo for weather when enabled.
        </p>
        <h2 className="text-lg font-semibold">Contact</h2>
        <p>
          Questions: <a className="text-primary underline" href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a>
        </p>
      </section>
    </main>
  );
}
