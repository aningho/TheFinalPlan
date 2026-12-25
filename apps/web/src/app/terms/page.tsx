/*
 * Draft terms page — marked DRAFT, not legal advice.
 */
import { BRAND } from "@tripbroker/core";
import { Alert } from "@tripbroker/ui";

export const metadata = { title: "Terms — draft" };

export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-10">
      <Alert tone="warning">DRAFT - not legal advice</Alert>
      <h1 className="text-3xl font-semibold text-ink">Terms of service</h1>
      <p className="text-sm text-muted">
        Working draft for {BRAND.name}. Tax, invoicing and refund rules need professional advice
        before launch.
      </p>
      <section className="space-y-2 text-sm text-ink">
        <h2 className="text-lg font-semibold">How the service works</h2>
        <p>
          {BRAND.name} sells ready-made trips through a booking request. The owner is a digital
          broker: after you send a request, the owner books hotels, inter-city transport and
          activities by hand on supplier websites.
        </p>
        <h2 className="text-lg font-semibold">Prices and payment</h2>
        <p>
          Prices shown are estimates or web-sourced values plus an editable safety buffer and
          service fee. There is no payment gateway on this site; payment status is recorded
          manually by the owner after you pay as agreed directly.
        </p>
        <h2 className="text-lg font-semibold">Changes and cancellation</h2>
        <p>
          You can cancel a request only while its status is still new. After the owner starts
          booking, cancellation and refunds depend on the suppliers&apos; rules. Your request keeps
          the price snapshot you sent even if the plan or settings change later.
        </p>
        <h2 className="text-lg font-semibold">Verification</h2>
        <p>
          Values tagged Web come from public web pages and always need verification. Values tagged
          Estimate come from editable settings. The owner confirms real prices before booking.
        </p>
      </section>
    </main>
  );
}
