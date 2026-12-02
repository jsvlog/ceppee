import type { SupabaseClient } from "@supabase/supabase-js";
import { PLANS, type Plan, type PlanId, type PlanTrack } from "@/lib/paymongo";

/**
 * Turns a checkout request into a grantable order — the ONE place a plan, level,
 * subject or majorship is validated, shared by the online checkout route and the
 * manual (GCash / bank transfer) route.
 *
 * Everything that decides how wide the pass is comes from the server: the amount
 * and the scope come from PLANS, and a subject / majorship has to exist in the
 * bank before it can be bought. The browser only ever names a plan.
 */

export interface OrderBody {
  track?: unknown;
  plan?: unknown;
  subject?: unknown;
  major?: unknown;
  level?: unknown;
}

export interface ResolvedOrder {
  planId: PlanId;
  plan: Plan;
  track: PlanTrack;
  scope: "track" | "level" | "subject";
  level: "elementary" | "secondary" | null;
  subject: string | null;
  /** The majorship when the subject is "Specialization". */
  major: string | null;
}

export type OrderResult = { ok: true; order: ResolvedOrder } | { ok: false; status: number; error: string };

export async function resolveOrder(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: SupabaseClient<any>,
  body: OrderBody
): Promise<OrderResult> {
  const track = String(body.track ?? "").toUpperCase();
  const planId = String(body.plan ?? "");

  if (track !== "CSE" && track !== "LET") {
    return { ok: false, status: 400, error: "Unknown track." };
  }
  if (!Object.prototype.hasOwnProperty.call(PLANS, planId)) {
    return { ok: false, status: 400, error: "Unknown plan." };
  }

  const plan = PLANS[planId as PlanId];
  if (!plan.tracks.includes(track as PlanTrack)) {
    return { ok: false, status: 400, error: `${plan.label} is not sold for ${track}.` };
  }

  // LET has two divisions, and the monthly pass buys one of them — the same
  // scope the complete package gives, just for 30 days. CSE has no divisions.
  let scope: "track" | "level" | "subject" = plan.scope;
  let level: "elementary" | "secondary" | null = plan.level ?? null;
  if (plan.leveled && track === "LET") {
    const wanted = String(body.level ?? "").toLowerCase();
    if (wanted !== "elementary" && wanted !== "secondary") {
      return { ok: false, status: 400, error: "Pick elementary (BEED) or secondary (BSED) first." };
    }
    scope = "level";
    level = wanted;
  }

  // A subject plan must name a paper the track really has, checked against the
  // bank — a made-up subject would otherwise buy a token that unlocks nothing.
  let subject: string | null = null;
  let major: string | null = null;
  if (plan.needsSubject) {
    subject = String(body.subject ?? "").trim();
    if (!subject) {
      return { ok: false, status: 400, error: "Pick a subject first." };
    }
    const { data: hit, error } = await admin
      .from("exam_questions")
      .select("id")
      .eq("track", track)
      .eq("is_active", true)
      .eq("subject", subject)
      .limit(1);
    if (error) {
      return { ok: false, status: 500, error: "Could not check the subject list." };
    }
    if (!hit || hit.length === 0) {
      return { ok: false, status: 400, error: `"${subject}" is not a ${track} subject.` };
    }

    // "Specialization" is not one paper — English, Filipino, Mathematics... each
    // is its own majorship, and a ₱299 pass buys exactly one of them.
    if (subject === "Specialization") {
      const wanted = String(body.major ?? "").trim();
      if (!wanted) {
        return { ok: false, status: 400, error: "Pick your majorship first." };
      }
      const { data: majorHit, error: majorErr } = await admin
        .from("exam_questions")
        .select("id")
        .eq("track", track)
        .eq("is_active", true)
        .eq("subject", "Specialization")
        .eq("specialization", wanted)
        .limit(1);
      if (majorErr) {
        return { ok: false, status: 500, error: "Could not check the majorship list." };
      }
      if (!majorHit || majorHit.length === 0) {
        return { ok: false, status: 400, error: `"${wanted}" is not a ${track} majorship.` };
      }
      major = wanted;
    }
  }

  return {
    ok: true,
    order: { planId: planId as PlanId, plan, track: track as PlanTrack, scope, level, subject, major },
  };
}
