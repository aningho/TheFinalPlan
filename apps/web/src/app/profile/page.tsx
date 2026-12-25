/*
 * Profile page: saved travellers, contact details and the optional passport
 * number (encrypted on the server; the page only learns whether one is saved).
 */
import { redirect } from "next/navigation";
import { travellerSchema } from "@tripbroker/core";
import { getProfile } from "@tripbroker/db";
import { Alert, PageHeader } from "@tripbroker/ui";
import { getSupabaseServer } from "@/lib/supabase";
import { ProfileForm } from "@/components/ProfileForm";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const supabase = await getSupabaseServer();
  if (!supabase) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <Alert tone="warning">Supabase is not configured for the user site yet.</Alert>
      </main>
    );
  }
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login?next=/profile");

  const profile = await getProfile(supabase, userData.user.id);
  const typed = profile as {
    full_name?: string | null;
    phone?: string | null;
    saved_travellers?: unknown;
    passport_number_enc?: string | null;
  } | null;

  const saved = Array.isArray(typed?.saved_travellers) ? typed.saved_travellers : [];
  const savedTravellers = saved
    .map((entry) => travellerSchema.safeParse(entry))
    .filter((result): result is { success: true; data: { full_name: string; date_of_birth?: string | null; notes?: string | null } } => result.success)
    .map((result) => ({
      full_name: result.data.full_name,
      date_of_birth: result.data.date_of_birth ?? "",
      notes: result.data.notes ?? "",
    }));

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <PageHeader
        title="Your profile"
        description="Saved travellers make booking requests faster. Your passport number is optional and encrypted at rest."
      />
      <ProfileForm
        initialFullName={typed?.full_name ?? ""}
        initialPhone={typed?.phone ?? ""}
        initialSavedTravellers={savedTravellers}
        initialHasPassport={Boolean(typed?.passport_number_enc)}
      />
    </main>
  );
}
