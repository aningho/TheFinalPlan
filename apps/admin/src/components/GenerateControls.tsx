"use client";

/*
 * Starts a planner job (or reuses an active one) and drives it tick by tick so
 * the progress bar reflects plan_jobs until the draft is saved. Regenerating a
 * published/archived plan creates a new version server-side.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button } from "@tripbroker/ui";

export type JobSummary = { id: string; status: string; progress: number; error?: string | null };

export function GenerateControls({
  planId,
  job,
  published,
}: {
  planId: string;
  job: JobSummary | null;
  published: boolean;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState(job?.progress ?? 0);
  const [status, setStatus] = useState(job?.status ?? "idle");
  const [message, setMessage] = useState<string | null>(job?.error ?? null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setMessage(null);
    setStatus("starting");
    try {
      const startResponse = await fetch(`/api/plans/${planId}/generate`, { method: "POST" });
      const start = (await startResponse.json()) as {
        jobId?: string;
        planId?: string;
        error?: string;
      };
      if (!startResponse.ok || !start.jobId || !start.planId) {
        setMessage(start.error ?? "Could not start generation.");
        setStatus("failed");
        return;
      }
      const jobId = start.jobId;
      const targetPlanId = start.planId;
      setProgress(0);
      setStatus("running");

      for (let attempt = 0; attempt < 15; attempt += 1) {
        const tickResponse = await fetch(`/api/jobs/${jobId}/tick`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ retry: false }),
        });
        const tick = (await tickResponse.json()) as {
          status?: string;
          progress?: number;
          error?: string;
        };
        if (typeof tick.progress === "number") setProgress(tick.progress);
        if (tick.status === "failed") {
          setMessage(tick.error ?? "Generation failed.");
          setStatus("failed");
          return;
        }
        if (tick.status === "done") {
          setProgress(100);
          setStatus("done");
          if (targetPlanId !== planId) {
            router.push(`/plans/${targetPlanId}`);
            router.refresh();
          } else {
            router.refresh();
          }
          return;
        }
        if (tick.status === "busy") {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          continue;
        }
        if (tick.status === "running") {
          setStatus("running");
          continue;
        }
        if (tick.status === "not_found") {
          setMessage("Job not found.");
          setStatus("failed");
          return;
        }
        setMessage("The job is still queued. Refresh to check progress, or let the cron finish it.");
        return;
      }
      setMessage("Still running. Refresh in a moment to see updated progress.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Network error while generating.");
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  const active = busy || status === "running" || status === "queued" || status === "starting";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={run} disabled={busy}>
          {busy ? "Generating…" : published ? "Regenerate (new version)" : "Generate"}
        </Button>
        {status !== "idle" ? (
          <span className="text-xs font-medium text-muted">
            {status === "done" ? "Done" : active ? `Running · ${progress}%` : status}
          </span>
        ) : null}
      </div>
      {active || progress > 0 ? (
        <div
          role="progressbar"
          aria-label="Plan generation progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-2.5 w-full overflow-hidden rounded-pill bg-primary-soft"
        >
          <div
            className="h-full rounded-pill bg-primary transition-all"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      ) : null}
      {message ? <Alert tone="danger">{message}</Alert> : null}
    </div>
  );
}
