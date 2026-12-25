"use client";

/*
 * Copies a value (traveller name, request id, etc.) to the clipboard.
 */
import { useState } from "react";
import { Button } from "@tripbroker/ui";

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    setFailed(false);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setFailed(true);
    }
  }

  return (
    <Button variant="secondary" onClick={copy} className="px-3 py-1 text-xs">
      {copied ? "Copied" : failed ? "Copy failed" : label}
    </Button>
  );
}
