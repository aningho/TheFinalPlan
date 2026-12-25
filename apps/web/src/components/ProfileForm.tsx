"use client";

/*
 * Profile form: name, phone, saved travellers and an optional passport number.
 * The passport is sent once to the server API (encrypted at rest) and never
 * pre-filled back into the browser.
 */
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Input, Label } from "@tripbroker/ui";

type SavedTraveller = {
  full_name: string;
  date_of_birth?: string | null;
  notes?: string | null;
};

export function ProfileForm({
  initialFullName,
  initialPhone,
  initialSavedTravellers,
  initialHasPassport,
}: {
  initialFullName: string;
  initialPhone: string;
  initialSavedTravellers: SavedTraveller[];
  initialHasPassport: boolean;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialFullName);
  const [phone, setPhone] = useState(initialPhone);
  const [travellers, setTravellers] = useState<SavedTraveller[]>(initialSavedTravellers);
  const [passportNumber, setPassportNumber] = useState("");
  const [removePassport, setRemovePassport] = useState(false);
  const [hasPassport, setHasPassport] = useState(initialHasPassport);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  function updateTraveller(index: number, field: keyof SavedTraveller, value: string) {
    setTravellers((current) =>
      current.map((entry, entryIndex) =>
        entryIndex === index ? { ...entry, [field]: value } : entry,
      ),
    );
  }

  async function save(event: FormEvent, options: { passportOnly?: boolean } = {}) {
    event.preventDefault();
    setMessage(null);
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {};
      if (!options.passportOnly) {
        payload.fullName = fullName;
        payload.phone = phone;
        payload.savedTravellers = travellers
          .map((traveller) => ({
            full_name: traveller.full_name.trim(),
            date_of_birth: traveller.date_of_birth?.trim() || null,
            notes: traveller.notes?.trim() || null,
          }))
          .filter((traveller) => traveller.full_name.length > 0);
      }
      if (removePassport) {
        payload.removePassport = true;
      } else if (passportNumber.trim()) {
        payload.passportNumber = passportNumber.trim();
      }
      const response = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        hasPassport?: boolean;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setMessage({ ok: false, text: data.error ?? "Could not save your profile." });
        return;
      }
      if (typeof data.hasPassport === "boolean") setHasPassport(data.hasPassport);
      setPassportNumber("");
      setRemovePassport(false);
      setMessage({ ok: true, text: "Profile saved." });
      router.refresh();
    } catch {
      setMessage({ ok: false, text: "Network error while saving your profile." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <form onSubmit={(event) => save(event)} className="space-y-4">
          <h2 className="text-xl font-semibold text-ink">Your details</h2>
          <div>
            <Label htmlFor="profile-name">Full name</Label>
            <Input
              id="profile-name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="profile-phone">Phone</Label>
            <Input
              id="profile-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-ink">Saved travellers</h3>
              <Button
                variant="secondary"
                onClick={() =>
                  setTravellers((current) => [
                    ...current,
                    { full_name: "", date_of_birth: "", notes: "" },
                  ])
                }
              >
                Add traveller
              </Button>
            </div>
            {travellers.length === 0 ? (
              <p className="text-sm text-muted">No saved travellers yet.</p>
            ) : (
              travellers.map((traveller, index) => (
                <div key={index} className="space-y-2 rounded-lg border border-line p-3">
                  <div>
                    <Label htmlFor={`saved-name-${index}`}>Full name</Label>
                    <Input
                      id={`saved-name-${index}`}
                      value={traveller.full_name}
                      onChange={(event) => updateTraveller(index, "full_name", event.target.value)}
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <Label htmlFor={`saved-dob-${index}`}>Date of birth (optional)</Label>
                      <Input
                        id={`saved-dob-${index}`}
                        type="date"
                        value={traveller.date_of_birth ?? ""}
                        onChange={(event) =>
                          updateTraveller(index, "date_of_birth", event.target.value)
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor={`saved-notes-${index}`}>Notes (optional)</Label>
                      <Input
                        id={`saved-notes-${index}`}
                        value={traveller.notes ?? ""}
                        onChange={(event) => updateTraveller(index, "notes", event.target.value)}
                      />
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      setTravellers((current) => current.filter((_, entry) => entry !== index))
                    }
                  >
                    Remove traveller
                  </Button>
                </div>
              ))
            )}
          </div>

          {message ? <Alert tone={message.ok ? "success" : "danger"}>{message.text}</Alert> : null}
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save profile"}
          </Button>
        </form>
      </Card>

      <Card>
        <form onSubmit={(event) => save(event, { passportOnly: true })} className="space-y-4">
          <h2 className="text-xl font-semibold text-ink">Passport number (optional)</h2>
          <p className="text-sm text-muted">
            {hasPassport ? "A passport number is saved." : "No passport number saved."} It is
            encrypted at rest with AES-256-GCM, visible only to the owner in the admin console,
            never logged and never sent to an AI model. Enter a new value to replace the saved one.
          </p>
          <div>
            <Label htmlFor="profile-passport">New passport number</Label>
            <Input
              id="profile-passport"
              autoComplete="off"
              value={passportNumber}
              onChange={(event) => setPassportNumber(event.target.value)}
              disabled={removePassport}
            />
          </div>
          {hasPassport ? (
            <label className="flex min-h-touch items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={removePassport}
                onChange={(event) => setRemovePassport(event.target.checked)}
              />
              Remove the saved passport number
            </label>
          ) : null}
          <Button type="submit" variant="secondary" disabled={busy}>
            {busy ? "Saving…" : "Save passport"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
