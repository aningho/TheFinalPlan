"use client";

/*
 * Booking request form: collects one name per traveller (prefilled from saved
 * travellers when available) and submits the cart item to /api/requests, then
 * opens the new request page.
 */
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Input, Label } from "@tripbroker/ui";

export type TravellerDraft = { full_name: string; date_of_birth: string; notes: string };

export function BookingRequestForm({
  cartItemId,
  count,
  initialDetails,
  startDate,
}: {
  cartItemId: string;
  count: number;
  initialDetails: TravellerDraft[];
  startDate: string;
}) {
  const router = useRouter();
  const [details, setDetails] = useState<TravellerDraft[]>(() =>
    Array.from({ length: count }, (_, index) =>
      initialDetails[index] ?? { full_name: "", date_of_birth: "", notes: "" },
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function update(index: number, field: keyof TravellerDraft, value: string) {
    setDetails((current) =>
      current.map((entry, entryIndex) =>
        entryIndex === index ? { ...entry, [field]: value } : entry,
      ),
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const clean = details.map((entry) => ({
      full_name: entry.full_name.trim(),
      date_of_birth: entry.date_of_birth.trim() || null,
      notes: entry.notes.trim() || null,
    }));
    if (clean.some((entry) => !entry.full_name)) {
      setError("Enter a full name for every traveller.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cartItemId,
          startDate,
          travellers: { count, details: clean },
        }),
      });
      const data = (await response.json()) as { requestId?: string; error?: string };
      if (!response.ok || !data.requestId) {
        setError(data.error ?? "Could not send the booking request.");
        return;
      }
      router.push(`/requests/${data.requestId}`);
      router.refresh();
    } catch {
      setError("Network error while sending the request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={onSubmit} className="space-y-4">
        <h2 className="text-xl font-semibold text-ink">Traveller details</h2>
        <p className="text-sm text-muted">
          These names are attached to your request so the owner can book tickets and rooms.
        </p>
        {details.map((entry, index) => (
          <fieldset key={index} className="space-y-2 rounded-lg border border-line p-3">
            <legend className="px-1 text-sm font-semibold text-ink">Traveller {index + 1}</legend>
            <div>
              <Label htmlFor={`traveller-name-${index}`}>Full name</Label>
              <Input
                id={`traveller-name-${index}`}
                required
                value={entry.full_name}
                onChange={(event) => update(index, "full_name", event.target.value)}
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <Label htmlFor={`traveller-dob-${index}`}>Date of birth (optional)</Label>
                <Input
                  id={`traveller-dob-${index}`}
                  type="date"
                  value={entry.date_of_birth}
                  onChange={(event) => update(index, "date_of_birth", event.target.value)}
                />
              </div>
              <div>
                <Label htmlFor={`traveller-notes-${index}`}>Notes (optional)</Label>
                <Input
                  id={`traveller-notes-${index}`}
                  value={entry.notes}
                  onChange={(event) => update(index, "notes", event.target.value)}
                />
              </div>
            </div>
          </fieldset>
        ))}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <Button type="submit" disabled={busy}>
          {busy ? "Sending request…" : "Send booking request"}
        </Button>
        <p className="text-xs text-muted">
          Sending a request does not charge you. The owner checks every price by hand and books
          everything for you.
        </p>
      </form>
    </Card>
  );
}
