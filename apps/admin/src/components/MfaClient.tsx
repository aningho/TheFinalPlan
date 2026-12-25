"use client";

/*
 * TOTP enrolment/verification for admin accounts. If no verified TOTP factor
 * exists it enrols one and shows the QR/secret; otherwise it challenges the
 * existing factor. Verifying upgrades the session to aal2.
 */
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@tripbroker/db/browser";
import { BRAND, authErrorMessage } from "@tripbroker/core";
import { Alert, Button, Card, Input, Label } from "@tripbroker/ui";

type Enrolment = { factorId: string; qrCode: string | null; secret: string | null };

export function MfaClient() {
  const router = useRouter();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function prepare() {
      const supabase = createBrowserSupabaseClient();
      if (!supabase) {
        setError("Supabase is not configured.");
        setLoading(false);
        return;
      }
      try {
        const { data, error: listError } = await supabase.auth.mfa.listFactors();
        if (cancelled) return;
        if (listError) {
          setError(authErrorMessage(listError));
          return;
        }
        const totp = (data?.all ?? data?.totp ?? []).filter(
          (factor) => factor.factor_type === "totp",
        );
        const verified = totp.find((factor) => factor.status === "verified");
        if (verified) {
          setFactorId(verified.id);
          return;
        }
        for (const factor of totp) {
          if (factor.status === "unverified") {
            await supabase.auth.mfa.unenroll({ factorId: factor.id });
          }
        }
        const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({
          factorType: "totp",
          issuer: BRAND.name,
          friendlyName: `${BRAND.name} admin`,
        });
        if (cancelled) return;
        if (enrollError || !enrolled) {
          setError(
            enrollError
              ? authErrorMessage(enrollError)
              : "Could not start TOTP enrolment. Enable MFA in Supabase Auth settings.",
          );
          return;
        }
        setFactorId(enrolled.id);
        setEnrolment({
          factorId: enrolled.id,
          qrCode: enrolled.totp?.qr_code ?? null,
          secret: enrolled.totp?.secret ?? null,
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void prepare();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const supabase = createBrowserSupabaseClient();
    if (!supabase || !factorId) return;
    setBusy(true);
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId,
      });
      if (challengeError || !challenge) {
        setError(authErrorMessage(challengeError));
        return;
      }
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code: code.trim(),
      });
      if (verifyError) {
        setError(authErrorMessage(verifyError));
        return;
      }
      router.replace("/");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="text-sm text-muted">Checking your MFA factors…</p>;

  return (
    <Card className="space-y-4">
      {enrolment?.qrCode ? (
        <div className="space-y-3">
          <p className="text-sm text-ink">
            Scan this QR code with your authenticator app, then enter the 6-digit code.
          </p>
          {/* The QR code is a data-URI SVG from Supabase, so next/image cannot optimise it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt="TOTP enrolment QR code"
            src={`data:image/svg+xml;utf8,${encodeURIComponent(enrolment.qrCode)}`}
            className="h-48 w-48 rounded-lg border border-line bg-white p-2"
          />
          {enrolment.secret ? (
            <p className="break-all text-xs text-muted">
              Manual secret: <code className="rounded bg-background px-1 py-0.5">{enrolment.secret}</code>
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-ink">
          Enter the 6-digit code from your authenticator app to unlock the admin console.
        </p>
      )}
      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <Label htmlFor="mfa-code">Authenticator code</Label>
          <Input
            id="mfa-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </div>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <Button type="submit" disabled={busy || !factorId} className="w-full">
          {busy ? "Verifying…" : "Verify and continue"}
        </Button>
      </form>
    </Card>
  );
}
