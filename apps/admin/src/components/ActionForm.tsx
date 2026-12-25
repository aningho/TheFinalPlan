"use client";

/*
 * Wraps a server action in a form with React 19 useActionState so validation
 * and publish-guard messages show inline instead of crashing the page.
 */
import { useActionState, type ReactNode } from "react";
import { Button } from "@tripbroker/ui";
import { IDLE_ACTION_STATE, type ActionState } from "@/lib/action-state";
import { cn } from "@tripbroker/ui";

export function ActionForm({
  action,
  submitLabel,
  children,
  className,
  buttonVariant = "primary",
  compact = false,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  children?: ReactNode;
  className?: string;
  buttonVariant?: "primary" | "secondary" | "ghost" | "danger";
  compact?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE_ACTION_STATE);
  return (
    <form action={formAction} className={cn("space-y-2", className)}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={buttonVariant} disabled={pending}>
          {pending ? "Working…" : submitLabel}
        </Button>
        {!compact && state.message ? (
          <p
            role="status"
            className={cn("text-sm", state.ok ? "text-success" : "text-danger")}
          >
            {state.message}
          </p>
        ) : null}
      </div>
      {compact && state.message ? (
        <p role="status" className={cn("text-xs", state.ok ? "text-success" : "text-danger")}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
