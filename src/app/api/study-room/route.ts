import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import type { StudyRoomPostStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Cooldown / mute is enforced by the database, not by this file:
 * `public.study_room_post_check(p_room_id)` is called here AND by the INSERT
 * policy on `study_room_messages`, so a student posting straight to PostgREST
 * with the anon key is refused the same way. The room row carries
 * `cooldown_seconds` so the composer can show the rule up front.
 */
async function loadStatus(
  supabase: Awaited<ReturnType<typeof createClient>>,
  roomId: string
): Promise<StudyRoomPostStatus> {
  const { data, error } = await supabase.rpc("study_room_post_check", { p_room_id: roomId });
  if (error) return { ok: true };
  return (data as StudyRoomPostStatus) ?? { ok: true };
}

function blockedMessage(status: StudyRoomPostStatus): string {
  if (status.code === "muted") {
    return status.muted_until
      ? `You are muted in this room until ${new Date(status.muted_until).toLocaleString("en-PH", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })}.`
      : "You are muted in this room. Message a coach or admin to ask why.";
  }
  if (status.code === "cooldown") {
    return `Slow down — this room allows one message every ${status.cooldown_seconds ?? 30} seconds. Try again in ${status.retry_after ?? 1}s.`;
  }
  if (status.code === "room_missing") return "This room is no longer available.";
  return "You cannot post here.";
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Admin: every live mute, so one can be lifted. Names come from the service
  // role because profiles are not readable across accounts from the browser.
  if (request.nextUrl.searchParams.get("mutes") === "1") {
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_admin")
      .eq("id", user.id)
      .maybeSingle();
    if (!profile?.is_admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const admin = getAdminClient();
    const [{ data: mutes, error: muteErr }, { data: profiles }, { data: rooms }] = await Promise.all([
      admin
        .from("study_room_mutes")
        .select("id, user_id, room_id, muted_until, reason, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      admin.from("profiles").select("id, full_name"),
      admin.from("study_rooms").select("id, title"),
    ]);
    if (muteErr) return NextResponse.json({ error: muteErr.message }, { status: 500 });

    const nameById = new Map((profiles ?? []).map((p) => [p.id as string, (p.full_name as string) ?? null]));
    const titleById = new Map((rooms ?? []).map((r) => [r.id as string, r.title as string]));
    const now = Date.now();
    const live = (mutes ?? [])
      .filter((m) => !m.muted_until || new Date(m.muted_until).getTime() > now)
      .map((m) => ({
        ...m,
        display_name: nameById.get(m.user_id) ?? "Ka-Ceppee",
        room_title: m.room_id ? titleById.get(m.room_id) ?? "Room" : "Every room",
      }));
    return NextResponse.json({ mutes: live });
  }

  const roomId = request.nextUrl.searchParams.get("room_id");
  const limit = Math.min(200, Math.max(10, Number(request.nextUrl.searchParams.get("limit")) || 80));

  if (!roomId) {
    const { data: recent, error } = await supabase.rpc("get_recent_study_chat", { p_limit: 5 });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ recent: recent ?? [] });
  }

  const { data: messages, error } = await supabase.rpc("get_study_room_messages", {
    p_room_id: roomId,
    p_limit: limit,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Sent with every poll so the composer disables itself the moment a mute or a
  // cooldown lands, without a second round-trip.
  const status = await loadStatus(supabase, roomId);
  return NextResponse.json({ messages: messages ?? [], status });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    room_id?: string;
    body?: string;
    message_id?: string;
  };

  if (body.action === "delete" && body.message_id) {
    // Allow sender or admin to delete a message
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_admin")
      .eq("id", user.id)
      .maybeSingle();

    const admin = getAdminClient();
    if (profile?.is_admin) {
      const { error } = await admin.from("study_room_messages").delete().eq("id", body.message_id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    } else {
      const { error } = await supabase
        .from("study_room_messages")
        .delete()
        .eq("id", body.message_id)
        .eq("user_id", user.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  const roomId = String(body.room_id || "").trim();
  const text = String(body.body || "").trim();
  if (!roomId) return NextResponse.json({ error: "Missing study room" }, { status: 400 });
  if (!text) return NextResponse.json({ error: "Message cannot be empty" }, { status: 400 });
  if (text.length > 1500) {
    return NextResponse.json({ error: "Message is too long (max 1,500 chars)" }, { status: 400 });
  }

  // Ask the database first, so a muted student and a student still inside the
  // room's cooldown get a plain answer instead of a 500 from a policy violation.
  const status = await loadStatus(supabase, roomId);
  if (!status.ok) {
    return NextResponse.json(
      { error: blockedMessage(status), code: status.code, status },
      { status: status.code === "room_missing" ? 404 : 403 }
    );
  }

  const { error: insertErr } = await supabase.from("study_room_messages").insert({
    room_id: roomId,
    user_id: user.id,
    body: text,
  });

  if (insertErr) {
    // The INSERT policy repeats the check, so a race (a second tab posted in the
    // same instant) lands here — re-read the status and answer in plain words.
    const after = await loadStatus(supabase, roomId);
    if (!after.ok) {
      return NextResponse.json(
        { error: blockedMessage(after), code: after.code, status: after },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  const { data: messages } = await supabase.rpc("get_study_room_messages", {
    p_room_id: roomId,
    p_limit: 80,
  });

  // The caller just posted, so a cooldown (if any) starts now.
  const next = await loadStatus(supabase, roomId);
  return NextResponse.json({ ok: true, messages: messages ?? [], status: next });
}
