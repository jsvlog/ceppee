import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next") ?? "/dashboard";
  // Same-origin paths only. The value is concatenated onto `origin` below, so an
  // unvalidated "//evil.com" would turn this login bounce into an open redirect.
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";

  // Behind Vercel the request URL carries the internal host; the public one is in
  // the forwarded headers. Redirecting to the wrong host drops the auth cookie it
  // just set — that reads as "Google worked but I'm still signed out".
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const isLocal = process.env.NODE_ENV === "development";
  const base =
    !isLocal && forwardedHost
      ? `${forwardedProto ?? "https"}://${forwardedHost}`
      : origin;

  // Google can come back with an error instead of a code (Cancel pressed,
  // consent refused). Forward the reason so /login can say more than "try again".
  const providerError = searchParams.get("error_description") || searchParams.get("error");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${base}${next}`);
    }
    return NextResponse.redirect(
      `${base}/login?error=${encodeURIComponent(error.message || "auth-failed")}`
    );
  }

  if (providerError) {
    return NextResponse.redirect(`${base}/login?error=${encodeURIComponent(providerError)}`);
  }

  return NextResponse.redirect(`${base}/login?error=auth-failed`);
}
