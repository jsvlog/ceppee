import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { clientIp, isBurst, isScraper } from "@/lib/bot-guard";

/**
 * Sits in front of every page render. Two cheap gates, in this order:
 *
 *  1. Known scraper / AI-crawler user agents get a 403 — they cost one proxy
 *     invocation and never touch a Server Component or Supabase.
 *  2. A client that looks like a browser but fires more than 120 page requests a
 *     minute gets a 429. Humans cannot do that; a mirroring crawler cannot avoid
 *     it.
 *
 * Anything that gets through is a page worth rendering.
 */
export async function proxy(request: NextRequest) {
  if (isScraper(request.headers.get("user-agent"))) {
    return new NextResponse("Crawling this site is not allowed.\n", {
      status: 403,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      },
    });
  }

  if (isBurst(clientIp(request.headers))) {
    return new NextResponse("Too many requests. Please slow down.\n", {
      status: 429,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "retry-after": "60",
      },
    });
  }

  return await updateSession(request);
}

export const config = {
  // Every page navigation needs this (it refreshes the Supabase session cookie),
  // but API routes do NOT: each one calls supabase.auth.getUser() through
  // @supabase/ssr, which refreshes and writes the cookie on its own response.
  // Leaving /api in the matcher charged a second function invocation for every
  // API call — and a chat that polls would pay it thousands of times a day.
  matcher: [
    "/((?!api/|_next/static|_next/image|_next/data|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest)$).*)",
  ],
};
