"use client";

/*
 * Signs the admin out through the browser Supabase client and returns to the
 * admin login page.
 */
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@tripbroker/db/browser";
import { Button } from "@tripbroker/ui";

export function SignOutButton() {
  const router = useRouter();
  async function signOut() {
    const supabase = createBrowserSupabaseClient();
    await supabase?.auth.signOut();
    router.replace("/login");
    router.refresh();
  }
  return (
    <Button variant="secondary" onClick={signOut}>
      Sign out
    </Button>
  );
}
