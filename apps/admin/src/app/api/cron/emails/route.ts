/*
 * Email outbox worker (cron, protected by CRON_SECRET). Sends queued rows from
 * email_outbox through the EmailProvider adapter (Resend), retries failed sends
 * with exponential backoff, and records delivery status. Request handlers only
 * ever queue rows; nothing sends email inline.
 */
import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@tripbroker/db/admin";
import { listDueEmails } from "@tripbroker/db";
import { createEmailProviderFromEnv } from "@tripbroker/core/providers";
import { isCronAuthorized } from "@/lib/cron";

export const dynamic = "force-dynamic";

const MAX_ATTEMPTS = 5;
const BATCH_SIZE = 20;

async function handle(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const admin = createServiceRoleClient();
  if (!admin) return Response.json({ error: "supabase_not_configured" }, { status: 503 });

  const provider = createEmailProviderFromEnv(process.env);
  if (!provider) {
    return Response.json({ error: "email_provider_not_configured" }, { status: 503 });
  }

  const due = await listDueEmails(admin, BATCH_SIZE);
  const results: Array<{ id: string; status: string }> = [];

  for (const email of due) {
    const attempts = Number(email.attempts ?? 0) + 1;
    let result: { ok: boolean; error?: string };
    try {
      result = await provider.send({
        to: email.to,
        subject: email.subject,
        body: email.body,
      });
    } catch (error) {
      result = { ok: false, error: error instanceof Error ? error.message : "send_failed" };
    }

    await admin.from("usage_log").insert({
      provider: provider.name,
      units: 1,
      cost_estimate: null,
      meta: { op: "email", ok: result.ok },
    });

    if (result.ok) {
      await admin
        .from("email_outbox")
        .update({
          status: "sent",
          attempts,
          sent_at: new Date().toISOString(),
          last_error: null,
        })
        .eq("id", email.id);
      results.push({ id: email.id, status: "sent" });
    } else if (attempts >= MAX_ATTEMPTS) {
      await admin
        .from("email_outbox")
        .update({
          status: "failed",
          attempts,
          last_error: (result.error ?? "send_failed").slice(0, 500),
        })
        .eq("id", email.id);
      results.push({ id: email.id, status: "failed" });
    } else {
      const delayMinutes = Math.min(60, 1 + attempts * attempts);
      await admin
        .from("email_outbox")
        .update({
          status: "queued",
          attempts,
          last_error: (result.error ?? "send_failed").slice(0, 500),
          send_after: new Date(Date.now() + delayMinutes * 60_000).toISOString(),
        })
        .eq("id", email.id);
      results.push({ id: email.id, status: "retrying" });
    }
  }

  return Response.json({ processed: results.length, results });
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
