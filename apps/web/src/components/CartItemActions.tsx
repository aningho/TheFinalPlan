"use client";

/*
 * Remove button for one cart item; calls the owner-scoped DELETE route and
 * refreshes the server-rendered cart.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@tripbroker/ui";

export function CartItemActions({ cartItemId }: { cartItemId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/cart/items/${cartItemId}`, { method: "DELETE" });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        setError(data.error ?? "Could not remove the item.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error while removing the item.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <Button variant="secondary" onClick={remove} disabled={busy}>
        {busy ? "Removing…" : "Remove from cart"}
      </Button>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
