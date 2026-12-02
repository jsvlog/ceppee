import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Display name only — the one profile field a student edits for themselves. */
export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { full_name?: string };
  const name = String(body.full_name ?? "")
    .replace(/\s+/g, " ")
    .trim();

  if (name.length < 2) return NextResponse.json({ error: "Name is too short" }, { status: 400 });
  if (name.length > 80) return NextResponse.json({ error: "Name is too long (max 80 characters)" }, { status: 400 });

  const { error } = await getAdminClient().from("profiles").update({ full_name: name }).eq("id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, full_name: name });
}
