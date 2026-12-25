"use client";

/*
 * Cancel button shown only while a request is still 'new'. Calls the
 * cancel_booking_request RPC which re-checks ownership and status server-side.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@tripbroker/db/browser";
import { Button } from "@tripbroker/ui";

export function CancelRequestButton({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function cancel() {
    if (typeof window !== "undefined" && !window.confirm("Cancel this booking request?")) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      if (!supabase) {
        setError("Supabase is not configured.");
        return;
      }
      const { error: rpcError } = await supabase.rpc("cancel_booking_request", {
        p_request_id: requestId,
      });
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      router.refresh();
    } catch {
      setError("Could not cancel the request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <Button variant="secondary" onClick={cancel} disabled={busy}>
        {busy ? "Cancelling…" : "Cancel request"}
      </Button>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
