/*
 * Starts a planner job for a plan shell (or creates a new draft version when
 * regenerating a published/archived plan). Admin + MFA required.
 */
import type { NextRequest } from "next/server";
import { recordAudit } from "@tripbroker/db";
import { createJobForPlan } from "@/lib/planner-runtime";
import { requireAdminApi } from "@/lib/auth";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ planId: string }> },
) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;
  const { admin, userId } = guard.ctx;
  const { planId } = await context.params;

  const { data: plan, error: planError } = await admin
    .from("plans")
    .select("*")
    .eq("id", planId)
    .maybeSingle();
  if (planError || !plan) {
    return Response.json({ error: "Plan not found" }, { status: 404 });
  }

  let workingPlan = plan as {
    id: string;
    destination_id: string;
    duration_days: number;
    mode: "normal" | "luxury";
    version: number;
    status: string;
  };

  if (workingPlan.status === "published" || workingPlan.status === "archived") {
    const { data: versions } = await admin
      .from("plans")
      .select("version")
      .eq("destination_id", workingPlan.destination_id)
      .eq("duration_days", workingPlan.duration_days)
      .eq("mode", workingPlan.mode)
      .order("version", { ascending: false })
      .limit(1);
    const currentVersion = Number(versions?.[0]?.version ?? workingPlan.version);
    const { data: created, error: createError } = await admin
      .from("plans")
      .insert({
        destination_id: workingPlan.destination_id,
        duration_days: workingPlan.duration_days,
        mode: workingPlan.mode,
        status: "draft",
        version: currentVersion + 1,
        title: null,
        itinerary: null,
        price_template: null,
      })
      .select("*")
      .single();
    if (createError || !created) {
      return Response.json(
        { error: createError?.message ?? "Could not create the new plan version" },
        { status: 500 },
      );
    }
    workingPlan = created as typeof workingPlan;
  }

  try {
    const { jobId, reused } = await createJobForPlan(admin, workingPlan);
    await recordAudit(admin, {
      actor: userId,
      action: reused ? "plan_job.reused" : "plan_job.created",
      entity: "plan_jobs",
      entityId: jobId,
      diff: { planId: workingPlan.id, version: workingPlan.version },
    });
    return Response.json({ planId: workingPlan.id, jobId, reused });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not start the job" },
      { status: 500 },
    );
  }
}
