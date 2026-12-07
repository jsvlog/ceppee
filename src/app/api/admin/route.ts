import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { isPhash, isSha256 } from "@/lib/receipt";

/**
 * Single admin mutation endpoint. Verifies the caller is an admin via the
 * cookie-based server client on EVERY call, then performs the action with
 * the service-role admin client.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.is_admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminClient();
  const body = await request.json();
  const { action, payload } = body as { action: string; payload: Record<string, unknown> };

  try {
    switch (action) {
      /* ---------- PAYMENTS ---------- */
      case "approve_payment": {
        // RPC via SERVER client (real admin JWT) — the RPC's internal is_admin()
        // guard needs auth.uid(); the service-role client has no user context and
        // would make is_admin() return false -> "Not authorized".
        const { error } = await supabase.rpc("approve_payment_request", {
          p_payment_id: payload.payment_id,
        });
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      case "reject_payment": {
        const { error } = await supabase.rpc("reject_payment_request", {
          p_payment_id: payload.payment_id,
          p_note: payload.note ?? null,
        });
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      /* ---------- MANUAL PAYMENTS (GCash / bank + receipt) ---------- */
      case "approve_manual_payment": {
        const { data: row, error: readError } = await admin
          .from("payments")
          .select("id, status, provider, payment_method, reference_number")
          .eq("id", payload.payment_id)
          .maybeSingle();
        if (readError) throw readError;
        if (!row) throw new Error("Payment not found");
        if (row.provider !== "manual") throw new Error("This is not a manual payment");
        // A rejected order can be approved too: the admin may have clicked the
        // wrong button, and re-sending the receipt should not be needed.
        if (row.status === "paid") throw new Error("This payment is already approved");
        if (row.status === "failed") throw new Error("This payment did not go through");

        // The same function an online purchase uses — scope, level, subject,
        // majorship, stacking and the exam-date cut-off all behave identically.
        const { data: granted, error: actError } = await admin.rpc("activate_payment", {
          p_payment_id: row.id,
          p_provider_ref: row.reference_number ? `manual:${row.reference_number}` : null,
          p_method: row.payment_method ?? "manual",
          p_raw: { source: "manual", approved_by: user.id },
        });
        if (actError) throw actError;

        await admin
          .from("payments")
          .update({ reviewed_at: new Date().toISOString(), reviewed_by: user.id, failure_note: null })
          .eq("id", row.id);

        const result = Array.isArray(granted) ? granted[0] : granted;
        return NextResponse.json({ ok: true, expires_at: result?.expires_at ?? null, days: result?.days ?? null });
      }
      case "undo_manual_payment": {
        const { data: row, error: readError } = await admin
          .from("payments")
          .select("id, user_id, track, scope, level, subject, specialization, status, granted_expires_at, provider")
          .eq("id", payload.payment_id)
          .maybeSingle();
        if (readError) throw readError;
        if (!row) throw new Error("Payment not found");
        if (row.provider !== "manual") throw new Error("This is not a manual payment");
        if (row.status !== "paid") throw new Error(`Nothing to undo — this payment is ${row.status}`);

        // Revoke exactly the pass this payment created: same track, scope, level,
        // subject and majorship, and the same expiry activate_payment() wrote.
        let q = admin
          .from("subscriptions")
          .select("id, expires_at")
          .eq("user_id", row.user_id)
          .eq("track", row.track)
          .eq("scope", row.scope ?? "track");
        q = row.level ? q.eq("level", row.level) : q.is("level", null);
        q = row.subject ? q.eq("subject", row.subject) : q.is("subject", null);
        q = row.specialization ? q.eq("specialization", row.specialization) : q.is("specialization", null);
        const { data: subs, error: subError } = await q;
        if (subError) throw subError;

        const granted = row.granted_expires_at ? new Date(row.granted_expires_at).getTime() : null;
        const match = (subs ?? []).find(
          (s) => granted === null || Math.abs(new Date(s.expires_at).getTime() - granted) < 2000
        );
        if (!match) {
          throw new Error(
            "Could not find the exact pass this payment created — change it in Users & Badges instead."
          );
        }

        const { error: revokeError } = await admin
          .from("subscriptions")
          .update({ status: "revoked", expires_at: new Date().toISOString() })
          .eq("id", match.id);
        if (revokeError) throw revokeError;

        const { error: resetError } = await admin
          .from("payments")
          .update({
            status: "pending",
            granted_expires_at: null,
            days_granted: null,
            activated_at: null,
            paid_at: null,
            reviewed_at: null,
            reviewed_by: null,
          })
          .eq("id", row.id);
        if (resetError) throw resetError;
        return NextResponse.json({ ok: true });
      }
      case "reject_manual_payment": {
        const note = String(payload.note ?? "").trim().slice(0, 400) || "Receipt could not be verified.";
        const { error } = await admin
          .from("payments")
          .update({
            status: "cancelled",
            failure_note: note,
            reviewed_at: new Date().toISOString(),
            reviewed_by: user.id,
          })
          .eq("id", payload.payment_id)
          .eq("provider", "manual")
          .eq("status", "pending");
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      // A receipt filed before fingerprints existed (or by a browser that could
      // not hash it): the admin panel hashes it in the browser from the signed
      // URL and stores the result here, so the duplicate check sees every row.
      case "scan_receipt": {
        const paymentId = String(payload.payment_id ?? "");
        if (!paymentId) throw new Error("Missing payment");
        const sha = isSha256(payload.sha256) ? String(payload.sha256) : null;
        const ph = isPhash(payload.phash) ? String(payload.phash) : null;
        if (!sha && !ph) throw new Error("Nothing to save for that receipt");
        const { error } = await admin
          .from("payments")
          .update({ proof_sha256: sha, proof_phash: ph, proof_scanned_at: new Date().toISOString() })
          .eq("id", paymentId);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      /* ---------- SUBSCRIPTIONS (manual management) ---------- */
      case "grant_sub": {
        const days = Number(payload.days) || 180;
        const expires = new Date(Date.now() + days * 86400000).toISOString();
        const { error } = await admin.from("subscriptions").upsert(
          {
            user_id: payload.user_id,
            track: payload.track,
            status: "active",
            started_at: new Date().toISOString(),
            expires_at: expires,
          },
          { onConflict: "user_id,track" }
        );
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      case "extend_sub": {
        // Extend from the CURRENT expiry (or now if already past)
        const { data: sub } = await admin
          .from("subscriptions")
          .select("expires_at")
          .eq("user_id", payload.user_id)
          .eq("track", payload.track)
          .maybeSingle();
        const base = sub && new Date(sub.expires_at) > new Date() ? new Date(sub.expires_at) : new Date();
        const newExp = new Date(base.getTime() + Number(payload.days) * 86400000).toISOString();
        const { error } = await admin
          .from("subscriptions")
          .update({ expires_at: newExp, status: "active" })
          .eq("user_id", payload.user_id)
          .eq("track", payload.track);
        if (error) throw error;
        return NextResponse.json({ ok: true, expires_at: newExp });
      }
      case "revoke_sub": {
        const { error } = await admin
          .from("subscriptions")
          .update({ status: "revoked" })
          .eq("user_id", payload.user_id)
          .eq("track", payload.track);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      /* ---------- TOPICS ---------- */
      case "save_topic": {
        const row = {
          id: payload.id as string | undefined,
          track: payload.track,
          title: payload.title as string,
          description: (payload.description as string) || null,
          order_index: Number(payload.order_index) || 0,
          is_published: payload.is_published !== false,
        };
        const { error } = row.id
          ? await admin.from("topics").update(row).eq("id", row.id)
          : await admin.from("topics").insert(row);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      case "delete_topic": {
        const { error } = await admin.from("topics").delete().eq("id", payload.id);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      /* ---------- LESSONS ---------- */
      case "save_lesson": {
        const row = {
          id: payload.id as string | undefined,
          topic_id: payload.topic_id,
          title: payload.title as string,
          content: (payload.content as string) || "",
          video_url: (payload.video_url as string) || null,
          order_index: Number(payload.order_index) || 0,
          is_published: payload.is_published !== false,
          is_free: !!payload.is_free,
          updated_at: new Date().toISOString(),
        };
        const { error } = row.id
          ? await admin.from("lessons").update(row).eq("id", row.id)
          : await admin.from("lessons").insert(row);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      case "delete_lesson": {
        const { error } = await admin.from("lessons").delete().eq("id", payload.id);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      /* ---------- EXAMS (blueprint papers) ---------- */
      case "save_exam": {
        const row = {
          id: payload.id as string | undefined,
          track: payload.track,
          title: payload.title as string,
          description: (payload.description as string) || null,
          mode: payload.mode || "mock",
          topic: (payload.topic as string) || null,
          level: (payload.level as string) || "both",
          specialization: (payload.specialization as string) || null,
          subjects: Array.isArray(payload.subjects) && payload.subjects.length ? payload.subjects : null,
          question_count: Number(payload.question_count) || 0,
          difficulty: Number(payload.difficulty) || 0,
          passing_pct: Number(payload.passing_pct) || (payload.track === "LET" ? 75 : 80),
          duration_minutes: Number(payload.duration_minutes) || 60,
          order_index: Number(payload.order_index) || 0,
          is_free_preview: !!payload.is_free_preview,
          is_active: payload.is_active !== false,
        };
        if (!row.title) throw new Error("Exam title is required");
        const { error } = row.id
          ? await admin.from("exams").update(row).eq("id", row.id)
          : await admin.from("exams").insert(row);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      case "delete_exam": {
        const { error } = await admin.from("exams").delete().eq("id", payload.id);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      /* ---------- QUESTIONS (question bank) ----------
       * All writes go through SECURITY DEFINER RPCs called with the ADMIN's own
       * session, because the prompt lives in exam_questions and the answer key
       * lives in question_keys — the RPC keeps them in sync atomically. */
      case "save_question": {
        const { data, error } = await supabase.rpc("admin_save_question", {
          p: {
            id: payload.id ?? null,
            exam_id: payload.exam_id ?? null,
            order_index: Number(payload.order_index) || 0,
            question_text: String(payload.question_text || "").trim(),
            choice_a: String(payload.choice_a || ""),
            choice_b: String(payload.choice_b || ""),
            choice_c: String(payload.choice_c || ""),
            choice_d: String(payload.choice_d || ""),
            correct_choice: String(payload.correct_choice || "A").toUpperCase(),
            explanation: (payload.explanation as string) || null,
            track: payload.track || null,
            level: payload.level || null,
            subject: payload.subject || null,
            subtopic: payload.subtopic || null,
            specialization: payload.specialization || null,
            difficulty: Number(payload.difficulty) || 2,
            is_free: !!payload.is_free,
            is_active: payload.is_active !== false,
            source: payload.source || null,
          },
        });
        if (error) throw error;
        return NextResponse.json({ ok: true, id: data });
      }
      case "delete_question": {
        const { data, error } = await supabase.rpc("admin_delete_questions", {
          p_ids: [payload.id as string],
        });
        if (error) throw error;
        return NextResponse.json({ ok: true, deleted: data });
      }
      case "delete_questions": {
        const ids = (payload.ids as string[]) ?? [];
        if (ids.length === 0) throw new Error("No questions selected");
        const { data, error } = await supabase.rpc("admin_delete_questions", { p_ids: ids });
        if (error) throw error;
        return NextResponse.json({ ok: true, deleted: data });
      }
      case "clear_bank": {
        const { data, error } = await supabase.rpc("admin_clear_bank", {
          p_track: (payload.track as string) || null,
          p_level: (payload.level as string) || null,
          p_subject: (payload.subject as string) || null,
          p_specialization: (payload.specialization as string) || null,
        });
        if (error) throw error;
        return NextResponse.json({ ok: true, deleted: data });
      }
      // Same RPC as import_questions — kept so older admin UI builds keep working.
      case "bulk_import_questions":
      case "import_questions": {
        const qs = payload.questions as Array<Record<string, unknown>>;
        if (!Array.isArray(qs) || qs.length === 0) throw new Error("No questions were parsed");
        if (qs.length > 500) throw new Error("Max 500 questions per batch — split the paste and import again.");

        // Defaults can come from the import target (exam or bank position).
        const defaults = (payload.defaults as Record<string, unknown>) ?? {};
        const rows = qs.map((q, i) => ({
          exam_id: (defaults.exam_id as string) || null,
          order_index: Number(q.order_index) || i + 1,
          question_text: String(q.question_text || "").trim(),
          choice_a: String(q.choice_a || "").trim(),
          choice_b: String(q.choice_b || "").trim(),
          choice_c: String(q.choice_c || "").trim(),
          choice_d: String(q.choice_d || "").trim(),
          correct_choice: String(q.correct_choice || defaults.correct_choice || "A").toUpperCase(),
          explanation: (q.explanation as string) || null,
          track: (q.track as string) || (defaults.track as string) || "CSE",
          level: (q.level as string) || (defaults.level as string) || "both",
          subject: (q.subject as string) || (defaults.subject as string) || null,
          subtopic: (q.subtopic as string) || (defaults.subtopic as string) || null,
          specialization: (q.specialization as string) || (defaults.specialization as string) || null,
          difficulty: Number(q.difficulty) || Number(defaults.difficulty) || 2,
          is_free: q.is_free === true || defaults.is_free === true,
          source: (q.source as string) || (defaults.source as string) || null,
        }));

        const bad = rows.find(
          (r) => !r.question_text || !r.choice_a || !r.choice_b || !r.choice_c || !r.choice_d
        );
        if (bad) throw new Error(`Question #${bad.order_index} is missing its text or one of the A-D choices.`);

        const { data, error } = await supabase.rpc("admin_import_questions", { p_rows: rows });
        if (error) throw error;
        return NextResponse.json({ ok: true, count: data ?? rows.length });
      }

      /* ---------- TESTIMONIALS ---------- */
      case "save_testimonial": {
        const row = {
          id: payload.id as string | undefined,
          name: String(payload.name || "").trim(),
          track: (payload.track as string) === "LET" ? "LET" : "CSE",
          role: ((payload.role as string) || "").trim() || null,
          quote: String(payload.quote || "").trim(),
          rating: Math.min(5, Math.max(1, Number(payload.rating) || 5)),
          photo_url: ((payload.photo_url as string) || "").trim() || null,
          is_published: payload.is_published !== false,
          sort_order: Number(payload.sort_order) || 0,
        };
        if (!row.name) throw new Error("Name is required");
        if (!row.quote) throw new Error("The testimonial message is required");
        const { error } = row.id
          ? await admin.from("testimonials").update(row).eq("id", row.id)
          : await admin.from("testimonials").insert(row);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      case "delete_testimonial": {
        const { data: existing } = await admin
          .from("testimonials")
          .select("photo_url")
          .eq("id", payload.id)
          .maybeSingle();
        const { error } = await admin.from("testimonials").delete().eq("id", payload.id);
        if (error) throw error;
        // Clean up the photo in storage too (best effort — never block the delete)
        const url = existing?.photo_url as string | undefined;
        const marker = "/object/public/testimonials/";
        if (url && url.includes(marker)) {
          const path = decodeURIComponent(url.split(marker)[1] ?? "");
          if (path) await admin.storage.from("testimonials").remove([path]);
        }
        return NextResponse.json({ ok: true });
      }

      /* ---------- COACHES ---------- */
      case "save_coach": {
        const fbRaw = ((payload.facebook_url as string) || "").trim();
        const row = {
          id: payload.id as string | undefined,
          name: String(payload.name || "").trim(),
          title: ((payload.title as string) || "").trim() || null,
          subjects: ((payload.subjects as string) || "").trim() || null,
          bio: ((payload.bio as string) || "").trim() || null,
          photo_url: ((payload.photo_url as string) || "").trim() || null,
          // Admins usually paste "facebook.com/xyz" without the scheme.
          facebook_url: fbRaw ? (fbRaw.startsWith("http") ? fbRaw : `https://${fbRaw}`) : null,
          track: ["CSE", "LET", "BOTH"].includes(String(payload.track))
            ? (String(payload.track) as "CSE" | "LET" | "BOTH")
            : "BOTH",
          sort_order: Number(payload.sort_order) || 0,
          is_active: payload.is_active !== false,
        };
        if (!row.name) throw new Error("Coach name is required");
        const { error } = row.id
          ? await admin.from("coaches").update(row).eq("id", row.id)
          : await admin.from("coaches").insert(row);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      case "delete_coach": {
        const { data: existingCoach } = await admin
          .from("coaches")
          .select("photo_url")
          .eq("id", payload.id)
          .maybeSingle();
        const { error } = await admin.from("coaches").delete().eq("id", payload.id);
        if (error) throw error;
        // Clean up the photo in storage too (best effort — never block the delete)
        const coachUrl = existingCoach?.photo_url as string | undefined;
        const coachMarker = "/object/public/coaches/";
        if (coachUrl && coachUrl.includes(coachMarker)) {
          const path = decodeURIComponent(coachUrl.split(coachMarker)[1] ?? "");
          if (path) await admin.storage.from("coaches").remove([path]);
        }
        return NextResponse.json({ ok: true });
      }

      /* ---------- SETTINGS ---------- */
      case "save_setting": {
        // upsert, not update: a key that has never been saved (e.g. the exam dates)
        // would otherwise match zero rows and report success while saving nothing.
        if (!payload.key) throw new Error("Missing setting key");
        const { error } = await admin
          .from("site_settings")
          .upsert(
            { key: String(payload.key), value: String(payload.value ?? ""), updated_at: new Date().toISOString() },
            { onConflict: "key" }
          );
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      case "make_admin": {
        const { error } = await admin
          .from("profiles")
          .update({ is_admin: !!payload.is_admin })
          .eq("id", payload.user_id);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      case "set_user_label": {
        const rawLabel = typeof payload.user_label === "string" ? payload.user_label.trim() : "";
        const rawColor = typeof payload.user_badge_color === "string" ? payload.user_badge_color.trim() : "";
        const { error } = await admin
          .from("profiles")
          .update({
            user_label: rawLabel || null,
            user_badge_color: rawColor || null,
          })
          .eq("id", payload.user_id);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      /* ---------- STUDY ROOMS ---------- */
      case "save_study_room": {
        const title = String(payload.title || "").trim();
        if (!title) throw new Error("Room title is required");
        const rawSlug = String(payload.slug || title)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "");
        if (!rawSlug) throw new Error("Room slug is required");

        const track = ["CSE", "LET", "BOTH"].includes(String(payload.track))
          ? (String(payload.track) as "CSE" | "LET" | "BOTH")
          : "BOTH";
        const category = ["general", "subject", "major", "exam"].includes(String(payload.category))
          ? (String(payload.category) as "general" | "subject" | "major" | "exam")
          : "general";

        const row = {
          id: payload.id as string | undefined,
          slug: rawSlug,
          title,
          subtitle: ((payload.subtitle as string) || "").trim() || null,
          track,
          category,
          subject: ((payload.subject as string) || "").trim() || null,
          specialization: ((payload.specialization as string) || "").trim() || null,
          icon: ((payload.icon as string) || "").trim() || "💬",
          sort_order: Number(payload.sort_order) || 0,
          is_active: payload.is_active !== false,
          // 0 = no cooldown. Capped at an hour so a typo cannot freeze a room.
          cooldown_seconds: Math.min(3600, Math.max(0, Math.round(Number(payload.cooldown_seconds) || 0))),
        };

        const { error } = row.id
          ? await admin.from("study_rooms").update(row).eq("id", row.id)
          : await admin.from("study_rooms").insert(row);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      case "delete_study_room": {
        const { error } = await admin.from("study_rooms").delete().eq("id", payload.id);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      /* ---------- STUDY ROOM MODERATION (cooldown + mutes) ---------- */
      case "set_room_cooldown": {
        const roomId = String(payload.room_id || "");
        if (!roomId) throw new Error("Missing study room");
        const seconds = Math.min(3600, Math.max(0, Math.round(Number(payload.cooldown_seconds) || 0)));
        const { error } = await admin
          .from("study_rooms")
          .update({ cooldown_seconds: seconds })
          .eq("id", roomId);
        if (error) throw error;
        return NextResponse.json({ ok: true, cooldown_seconds: seconds });
      }
      case "mute_study_room_user": {
        const target = String(payload.user_id || "");
        if (!target) throw new Error("Missing user to mute");
        // room_id null = muted in every room; minutes null = until unmute.
        const roomId = payload.room_id ? String(payload.room_id) : null;
        const minutes = Number(payload.minutes);
        const mutedUntil = Number.isFinite(minutes) && minutes > 0
          ? new Date(Date.now() + minutes * 60000).toISOString()
          : null;
        const reason = ((payload.reason as string) || "").trim().slice(0, 300) || null;

        // One live mute per (user, room) — a second mute replaces the first so
        // the list never accumulates duplicates for the same pair.
        let clear = admin.from("study_room_mutes").delete().eq("user_id", target);
        clear = roomId ? clear.eq("room_id", roomId) : clear.is("room_id", null);
        const { error: clearError } = await clear;
        if (clearError) throw clearError;

        const { error } = await admin.from("study_room_mutes").insert({
          user_id: target,
          room_id: roomId,
          muted_until: mutedUntil,
          reason,
          created_by: user.id,
        });
        if (error) throw error;
        return NextResponse.json({ ok: true, muted_until: mutedUntil });
      }
      case "unmute_study_room_user": {
        let q = admin.from("study_room_mutes").delete().eq("user_id", String(payload.user_id || ""));
        if (payload.mute_id) {
          q = admin.from("study_room_mutes").delete().eq("id", String(payload.mute_id));
        } else if (payload.room_id) {
          q = q.eq("room_id", String(payload.room_id));
        } else {
          // No room named = lift every mute on that student.
          q = q.neq("user_id", "00000000-0000-0000-0000-000000000000");
        }
        const { error } = await q;
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Unexpected error" },
      { status: 500 }
    );
  }
}
