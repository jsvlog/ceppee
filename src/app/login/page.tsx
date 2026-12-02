"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import LogoMark from "@/components/LogoMark";
import PasswordInput from "@/components/PasswordInput";
import SocialAuthButton from "@/components/SocialAuthButton";
import EmailConfirmationPanel from "@/components/EmailConfirmationPanel";

const MIN_PASSWORD = 6;
const FACEBOOK_LOGIN_ON = process.env.NEXT_PUBLIC_FACEBOOK_LOGIN === "on";

function LoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Set when a confirmation mail is waiting: the form is replaced by a panel that
  // explains the step and can send the mail again.
  const [awaiting, setAwaiting] = useState<{ email: string; reason: "signup" | "login" } | null>(
    null
  );

  useEffect(() => {
    if (searchParams.get("mode") === "signup") setMode("signup");
  }, [searchParams]);

  // /auth/callback bounces failures back here as ?error=… so the form can explain
  // what went wrong instead of just reloading.
  useEffect(() => {
    const incoming = searchParams.get("error");
    if (!incoming) return;
    const readable = incoming.replace(/\+/g, " ");
    setError(
      incoming === "auth-failed"
        ? "We couldn't finish that. Please try again."
        : // Facebook hands back no email for phone-only or private accounts, and
          // GoTrue's wording for it means nothing to a student.
          /email/i.test(readable) && /provider|facebook/i.test(readable)
          ? "Your Facebook account didn't share an email address with us. Add an email to Facebook, or sign in with Google / your email and password."
          : readable
    );
  }, [searchParams]);

  const nextUrl = searchParams.get("next") || "/dashboard";

  const passwordMismatch =
    mode === "signup" && confirmPassword.length > 0 && confirmPassword !== password;
  const canSubmit =
    !loading &&
    (mode === "login" || (password.length >= MIN_PASSWORD && password === confirmPassword));

  const switchMode = (next: "login" | "signup") => {
    setMode(next);
    setError(null);
    setMessage(null);
    setConfirmPassword("");
    setAwaiting(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (mode === "signup" && password !== confirmPassword) {
      setError("Those passwords don't match yet - type the same password in both boxes.");
      return;
    }

    setLoading(true);
    const supabase = createClient();

    try {
      if (mode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextUrl)}`,
          },
        });
        if (signUpError) {
          // When confirmation is on but the mail server refuses the address,
          // GoTrue fails the WHOLE signup and says `Email address "…" is invalid`,
          // which reads as if the student typed their own address wrong.
          setError(
            /is invalid|not authorized|rate limit|error sending|email_address/i.test(
              signUpError.message
            )
              ? "We couldn't send the confirmation email just now. Try again in a few minutes, or continue with Google instead."
              : signUpError.message
          );
        } else if (data.session) {
          // Email confirmation is disabled on the project - auto signed in
          router.push(nextUrl);
          router.refresh();
        } else if (data.user && data.user.identities && data.user.identities.length === 0) {
          // Supabase answers 200 for an address that already has an account and
          // says nothing else, so this is the only signal that nothing was sent.
          setError("That email already has an account. Log in instead, or reset the password.");
        } else {
          setAwaiting({ email, reason: "signup" });
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) {
          // The account exists but the confirmation link was never opened: offer
          // the resend panel instead of a dead-end "Email not confirmed" line.
          if (/email not confirmed|not confirmed/i.test(signInError.message)) {
            setAwaiting({ email, reason: "login" });
          } else {
            setError(signInError.message);
          }
        } else {
          router.push(nextUrl);
          router.refresh();
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="gradient-hero relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-16">
      <div className="orb orb-green -left-24 -top-24" />
      <div className="orb orb-gold -bottom-24 -right-20" />
      <div className="relative w-full max-w-md">
        <div className="mb-8 text-center">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <LogoMark size="md" shadow={false} className="shadow-lg" />
            <span className="text-2xl font-extrabold text-[#16331f]">
              Teacher Ceppee<span className="gradient-text"> Review</span>
            </span>
          </Link>
        </div>

        <div className="card p-8">
          <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-[#dcfce7] p-1">
            <button
              onClick={() => switchMode("login")}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === "login" ? "bg-white text-[#16331f] shadow" : "text-[#5c7863]"
              }`}
            >
              Log in
            </button>
            <button
              onClick={() => switchMode("signup")}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === "signup" ? "bg-white text-[#16331f] shadow" : "text-[#5c7863]"
              }`}
            >
              Sign up
            </button>
          </div>

          {awaiting ? (
            <EmailConfirmationPanel
              email={awaiting.email}
              next={nextUrl}
              reason={awaiting.reason}
              onBack={() => {
                setAwaiting(null);
                setError(null);
                setMessage(null);
                setPassword("");
                setConfirmPassword("");
              }}
            />
          ) : (
            <>
          <h1 className="mb-1 text-xl font-bold text-[#16331f]">
            {mode === "login" ? "Welcome back!" : "Create your account"}
          </h1>
          <p className="mb-6 text-sm text-[#5c7863]">
            {mode === "login"
              ? "Log in to continue your review."
              : "It's a free account - you only pay once you subscribe."}
          </p>

          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}
          {message && (
            <div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
              {message}
            </div>
          )}

          <div className="space-y-2.5">
            <SocialAuthButton
              provider="google"
              next={nextUrl}
              onError={setError}
              disabled={loading}
            />
            {/* Meta will not let a Facebook Login app serve non-role users until the
                business behind it is verified AND public_profile clears App Review.
                The button stays in the code; it appears when NEXT_PUBLIC_FACEBOOK_LOGIN=on
                is set at build time. */}
            {FACEBOOK_LOGIN_ON && (
              <SocialAuthButton
                provider="facebook"
                next={nextUrl}
                onError={setError}
                disabled={loading}
              />
            )}
          </div>

          <div className="my-6 flex items-center gap-3">
            <span className="h-px flex-1 bg-[#d9e6d3]" />
            <span className="text-xs font-semibold uppercase tracking-wide text-[#94a896]">
              or use your email
            </span>
            <span className="h-px flex-1 bg-[#d9e6d3]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#3d5c44]">Full name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="input-warm"
                  placeholder="Juan Dela Cruz"
                  autoComplete="name"
                />
              </div>
            )}
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#3d5c44]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-warm"
                placeholder="you@email.com"
                autoComplete="email"
              />
            </div>

            <PasswordInput
              id="password"
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={MIN_PASSWORD}
              hint={mode === "signup" ? `At least ${MIN_PASSWORD} characters.` : null}
            />

            {mode === "signup" && (
              <PasswordInput
                id="confirm-password"
                label="Confirm password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                hint="Type the same password again."
                error={passwordMismatch ? "Passwords don't match yet." : null}
              />
            )}

            <button type="submit" disabled={!canSubmit} className="btn-primary w-full py-3 text-sm">
              {loading ? "Just a moment..." : mode === "login" ? "Log in" : "Create account"}
            </button>
          </form>

          <p className="mt-6 text-center text-xs leading-relaxed text-[#94a896]">
            By continuing, you agree to use Teacher Ceppee Review for your personal exam
            preparation.{" "}
            <Link href="/privacy" className="underline hover:text-[#3d5c44]">
              Privacy Policy
            </Link>
          </p>
            </>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-[#5c7863]">
          <Link href="/" className="hover:text-[#16331f]">← Back to homepage</Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#f6faf4]"><div className="skeleton h-10 w-48 rounded-xl" /></div>}>
      <LoginInner />
    </Suspense>
  );
}
