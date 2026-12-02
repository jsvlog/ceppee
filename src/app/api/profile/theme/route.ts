import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * The account's copy of the dark-mode choice. The browser already knows its own
 * answer (cookie + localStorage, see lib/theme.ts); this is what lets the choice
 * follow a student to another device, and it is why the toggle stopped "resetting"
 * after a deploy — the cookie is no longer the only memory.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ theme: null }, { status: 401 });

  const { data } = await supabase.from("profiles").select("theme").eq("id", user.id).maybeSingle();
  return NextResponse.json({ theme: (data?.theme as string | null) ?? null });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { theme?: string };
  const theme = body.theme === "dark" ? "dark" : body.theme === "light" ? "light" : null;
  if (!theme) return NextResponse.json({ error: "Unknown theme" }, { status: 400 });

  const { error } = await getAdminClient().from("profiles").update({ theme }).eq("id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, theme });
}
