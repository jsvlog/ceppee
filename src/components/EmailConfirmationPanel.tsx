"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

function MailIcon() {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
      <path d="m3.5 6.5 8.5 6 8.5-6" />
    </svg>
  );
}

/** Supabase refuses a second mail to the same address inside 60 seconds. */
const RESEND_SECONDS = 60;

export type EmailConfirmationPanelProps = {
  email: string;
  next?: string;
  /** "signup" = account created; "login" = tried to log in before confirming. */
  reason: "signup" | "login";
  onBack: () => void;
};

/**
 * Shown instead of the form once a confirmation mail is on its way.
 *
 * Without it the old page printed a one-line "check your email" note that looked
 * identical to a failed submit, and a student who never got the mail had nowhere
 * to go: the account exists, log-in is refused until the link is clicked, and
 * signing up again just says the address is taken.
 */
export default function EmailConfirmationPanel({
  email,
  next = "/dashboard",
  reason,
  onBack,
}: EmailConfirmationPanelProps) {
  const [cooldown, setCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => setCooldown((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  const resend = async () => {
    setResending(true);
    setNote(null);
    setResendError(null);

    const supabase = createClient();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });

    if (error) {
      // GoTrue's own wording ("Email address … is invalid", 429, "email address
      // not authorized") means nothing to a student and reads as if their
      // account is broken, so it is never shown raw.
      setResendError(
        /only request this after|rate limit|too many|429/i.test(error.message)
          ? "That was too quick — please wait a minute before asking for another email."
          : "We couldn't send that email just now. Try again in a few minutes, or message us at m.me/teacherceppee and we'll confirm the account for you."
      );
    } else {
      setNote(`Sent again. Give it a minute, then check ${email} and the Spam folder.`);
      setCooldown(RESEND_SECONDS);
    }
    setResending(false);
  };

  return (
    <div className="text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#dcfce7] text-[#15803d]">
        <MailIcon />
      </div>

      <h1 className="mb-1 text-xl font-bold text-[#16331f]">
        {reason === "signup" ? "One more step" : "Confirm your email first"}
      </h1>
      <p className="mb-1 text-sm text-[#5c7863]">
        {reason === "signup"
          ? "Your account is created. We sent a confirmation link to:"
          : "This account hasn't been confirmed yet. We sent the link to:"}
      </p>
      <p className="mb-4 break-all text-sm font-bold text-[#16331f]">{email}</p>

      <p className="mb-5 text-sm leading-relaxed text-[#3d5c44]">
        Open that email and tap the link — you'll be signed in straight away.
        Nothing in your inbox after a minute? Look under Spam or Promotions, then
        ask for another one below.
      </p>

      {note && (
        <div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-left text-sm break-words text-green-700">
          {note}
        </div>
      )}
      {resendError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-left text-sm break-words text-red-700">
          {resendError}
        </div>
      )}

      <button
        type="button"
        onClick={resend}
        disabled={resending || cooldown > 0}
        className="btn-primary w-full py-3 text-sm"
      >
        {resending
          ? "Sending..."
          : cooldown > 0
            ? `Send again in ${cooldown}s`
            : "Send the email again"}
      </button>

      <button
        type="button"
        onClick={onBack}
        className="mt-3 w-full rounded-xl border-[1.5px] border-[#d9e6d3] bg-white px-4 py-3 text-sm font-semibold text-[#3d5c44] transition hover:bg-[#f6faf4]"
      >
        Use a different email address
      </button>
    </div>
  );
}
