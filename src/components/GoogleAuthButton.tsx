"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65Z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24.1 24.1 0 0 0 0 21.56l7.98-6.19Z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"
      />
    </svg>
  );
}

export type GoogleAuthButtonProps = {
  /** Where the callback drops the user after a successful round-trip. */
  next?: string;
  /** Surface a failure on the parent form (disabled provider, network, …). */
  onError: (message: string | null) => void;
  disabled?: boolean;
  label?: string;
};

/**
 * "Continue with Google" — Supabase OAuth (PKCE) that lands back on
 * /auth/callback, which exchanges the code for a session cookie. `next` rides
 * along so a student bounced off /review/N keeps their destination.
 *
 * Two non-obvious steps:
 *
 * 1. `skipBrowserRedirect` so we receive the authorize URL instead of being
 *    navigated straight away. In that mode supabase-js appends
 *    `skip_http_redirect=true` to the URL it returns — opening THAT would make
 *    GoTrue answer with JSON instead of Google's consent screen, so it is
 *    stripped before navigating.
 * 2. The probe. With the Google provider not enabled on the Supabase project,
 *    /authorize answers `400 {"error_code":"validation_failed"}` and navigating
 *    blindly dumps that raw JSON on the student's screen. Asking first costs one
 *    request and turns it into a sentence they can act on.
 */
export default function GoogleAuthButton({
  next = "/dashboard",
  onError,
  disabled = false,
  label = "Continue with Google",
}: GoogleAuthButtonProps) {
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    setLoading(true);
    onError(null);

    const supabase = createClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        skipBrowserRedirect: true,
        redirectTo,
        // Always show the chooser: phones and shared school laptops are often
        // already signed into a different Gmail, and silently reusing it looks
        // like the site logged into the wrong account.
        queryParams: { prompt: "select_account" },
      },
    });

    if (error || !data?.url) {
      onError("Couldn't start Google sign-in. Please use your email and password instead.");
      setLoading(false);
      return;
    }

    const target = new URL(data.url);
    target.searchParams.delete("skip_http_redirect");
    const goToGoogle = target.toString();

    try {
      const probe = await fetch(data.url, { redirect: "manual" });
      if (probe.type === "opaqueredirect" || probe.status === 0 || probe.ok) {
        // Configured: an opaque redirect to Google (or a JSON body carrying the
        // authorize url). Either way, carry on.
        window.location.assign(goToGoogle);
        return;
      }
      const body = (await probe.json().catch(() => null)) as
        | { msg?: string; message?: string }
        | null;
      const detail = body?.msg || body?.message || "";
      onError(
        /not enabled|unsupported provider/i.test(detail)
          ? "Google sign-in isn't switched on for this site yet. Please log in with your email and password."
          : detail || "Couldn't start Google sign-in. Please try again."
      );
      setLoading(false);
    } catch {
      // The probe failed (offline, CORS quirk) — the real navigation may still
      // work, so don't block the student on a diagnostic request.
      window.location.assign(goToGoogle);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || loading}
      className="flex w-full items-center justify-center gap-2.5 rounded-xl border-[1.5px] border-[#d9e6d3] bg-white px-4 py-3 text-sm font-semibold text-[#16331f] shadow-sm transition hover:border-[#16a34a]/50 hover:bg-[#f6faf4] disabled:cursor-not-allowed disabled:opacity-60"
    >
      {loading ? (
        <span className="h-[18px] w-[18px] animate-spin rounded-full border-2 border-[#d9e6d3] border-t-[#16a34a]" />
      ) : (
        <GoogleGlyph />
      )}
      {loading ? "Connecting to Google…" : label}
    </button>
  );
}
