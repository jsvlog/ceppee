import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { clientIp, hasSessionCookie, isBurst, isScraper, pageBudget } from "@/lib/bot-guard";

function tooMany(message: string, retryAfter: string) {
  return new NextResponse(message, {
    status: 429,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": retryAfter,
    },
  });
}

/**
 * Sits in front of every page render. Three cheap gates, in this order:
 *
 *  1. Known scraper / AI-crawler user agents (or no user agent at all) get a 403 —
 *     they cost one proxy invocation and never touch a Server Component or Supabase.
 *  2. More than 120 page requests in a minute from one IP gets a 429.
 *  3. More than 240 page requests in an hour from an IP that has no session cookie
 *     gets a 429. This is the one that catches a crawler pacing itself: one content
 *     page every two or three seconds is invisible to a per-minute limit and is
 *     endless to a reading library of 700 sections.
 *
 * Anything that gets through is a page worth rendering.
 */
export async function proxy(request: NextRequest) {
  const userAgent = request.headers.get("user-agent");

  if (isScraper(userAgent)) {
    return new NextResponse("Crawling this site is not allowed.\n", {
      status: 403,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      },
    });
  }

  const ip = clientIp(request.headers);

  if (isBurst(ip)) return tooMany("Too many requests. Please slow down.\n", "60");

  const budget = pageBudget(ip, hasSessionCookie(request.cookies.getAll()));
  if (budget.report) {
    // Lands in Vercel → Logs, which is how an offender with a browser-shaped user
    // agent gets named without a dashboard session.
    console.log(
      `[page-budget] ${budget.count}/h ua="${userAgent}" path="${request.nextUrl.pathname}"`
    );
  }
  if (budget.over) return tooMany("Too many requests. Please slow down.\n", "900");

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
