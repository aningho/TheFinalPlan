/*
 * Removes one cart item. RLS allows the owner (via cart ownership) to delete.
 */
import type { NextRequest } from "next/server";
import { getSignedInUser, getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const supabase = await getSupabaseServer();
  if (!supabase) return Response.json({ error: "supabase_not_configured" }, { status: 503 });
  const session = await getSignedInUser();
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const { id } = await context.params;
  const { error } = await session.supabase.from("cart_items").delete().eq("id", id);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
