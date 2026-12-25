"use client";

/*
 * Navbar auth menu: reacts to Supabase auth state changes and shows sign-in /
 * sign-up links or the signed-in links (cart, requests, profile, sign out).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@tripbroker/db/browser";
import type { User } from "@supabase/supabase-js";

export function AuthMenu() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      queueMicrotask(() => setReady(true));
      return;
    }
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user ?? null);
      setReady(true);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    const supabase = createBrowserSupabaseClient();
    await supabase?.auth.signOut();
    router.push("/");
    router.refresh();
  }

  if (!ready) {
    return <span className="text-sm text-muted">Account</span>;
  }

  if (!user) {
    return (
      <div className="flex items-center gap-2 text-sm">
        <Link
          href="/login"
          className="inline-flex min-h-touch items-center rounded-pill px-3 font-semibold text-primary hover:bg-primary-soft"
        >
          Sign in
        </Link>
        <Link
          href="/signup"
          className="inline-flex min-h-touch items-center rounded-pill border border-primary bg-primary px-3 font-semibold text-primary-foreground hover:bg-primary-hover"
        >
          Sign up
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1 text-sm sm:gap-2">
      <Link
        href="/cart"
        className="inline-flex min-h-touch items-center rounded-pill px-3 font-medium text-ink hover:bg-primary-soft"
      >
        Cart
      </Link>
      <Link
        href="/requests"
        className="inline-flex min-h-touch items-center rounded-pill px-3 font-medium text-ink hover:bg-primary-soft"
      >
        My requests
      </Link>
      <Link
        href="/profile"
        className="inline-flex min-h-touch items-center rounded-pill px-3 font-medium text-ink hover:bg-primary-soft"
      >
        Profile
      </Link>
      <button
        type="button"
        onClick={signOut}
        className="inline-flex min-h-touch items-center rounded-pill border border-line px-3 font-medium text-ink hover:bg-primary-soft"
      >
        Sign out
      </button>
    </div>
  );
}
