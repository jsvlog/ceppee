import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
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
