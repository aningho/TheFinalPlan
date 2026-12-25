/*
 * Cron worker for unfinished planner jobs (protected by CRON_SECRET). Runs one
 * step for up to two due jobs per invocation so each tick stays fast.
 */
import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@tripbroker/db/admin";
import { isCronAuthorized } from "@/lib/cron";
import { tickJob } from "@/lib/planner-runtime";

export const dynamic = "force-dynamic";

async function handle(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const admin = createServiceRoleClient();
  if (!admin) return Response.json({ error: "supabase_not_configured" }, { status: 503 });

  const nowISO = new Date().toISOString();
  const { data: jobs } = await admin
    .from("plan_jobs")
    .select("id")
    .in("status", ["queued", "running"])
    .or(`locked_until.is.null,locked_until.lt.${nowISO}`)
    .order("updated_at", { ascending: true })
    .limit(2);

  const results = [];
  for (const job of (jobs ?? []) as Array<{ id: string }>) {
    const result = await tickJob(admin, job.id, null);
    results.push({ jobId: job.id, ...result });
  }
  return Response.json({ ticked: results.length, results });
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
