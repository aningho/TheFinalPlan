/*
 * Returns one planner job's status/progress for the admin progress bar.
 */
import type { NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/auth";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;
  const { admin } = guard.ctx;
  const { id } = await context.params;

  const { data: job } = await admin
    .from("plan_jobs")
    .select("id, plan_id, status, step, progress, error, updated_at, state")
    .eq("id", id)
    .maybeSingle();
  if (!job) return Response.json({ error: "Job not found" }, { status: 404 });

  const completed = Array.isArray((job.state as { completed?: unknown })?.completed)
    ? ((job.state as { completed: string[] }).completed)
    : [];
  return Response.json({
    id: job.id,
    planId: job.plan_id,
    status: job.status,
    progress: job.progress,
    step: job.step,
    completedSteps: completed,
    error: job.error,
    updatedAt: job.updated_at,
  });
}
