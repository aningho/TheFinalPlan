/*
 * Runs the next planner step for one job (admin + MFA). A failed job can be
 * retried by passing { retry: true }; completed steps are skipped safely.
 */
import type { NextRequest } from "next/server";
import { tickJob } from "@/lib/planner-runtime";
import { requireAdminApi } from "@/lib/auth";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;
  const { admin, userId } = guard.ctx;
  const { id } = await context.params;

  let retry = false;
  try {
    const body = (await request.json()) as { retry?: unknown };
    retry = body?.retry === true;
  } catch {
    retry = false;
  }

  if (retry) {
    await admin
      .from("plan_jobs")
      .update({ status: "queued", error: null, locked_until: null })
      .eq("id", id)
      .eq("status", "failed");
  }

  const result = await tickJob(admin, id, userId);
  const statusCode =
    result.status === "not_found" ? 404 : result.status === "failed" ? 500 : 200;
  return Response.json(result, { status: statusCode });
}
