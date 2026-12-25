/*
 * Draft contact page — marked DRAFT, not legal advice.
 */
import { BRAND } from "@tripbroker/core";
import { Alert, Card } from "@tripbroker/ui";

export const metadata = { title: "Contact — draft" };

export default function ContactPage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-10">
      <Alert tone="warning">DRAFT - not legal advice</Alert>
      <h1 className="text-3xl font-semibold text-ink">Contact</h1>
      <Card className="space-y-2 text-sm text-ink">
        <p>
          Email the owner at{" "}
          <a className="font-semibold text-primary underline" href={`mailto:${BRAND.supportEmail}`}>
            {BRAND.supportEmail}
          </a>
          .
        </p>
        <p className="text-muted">
          Include your request reference when writing about an existing booking request.
        </p>
      </Card>
    </main>
  );
}
