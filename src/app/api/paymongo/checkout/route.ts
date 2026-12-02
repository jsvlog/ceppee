import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { createCheckoutSession } from "@/lib/paymongo";
import { resolveOrder } from "@/lib/order";
import { activeProvider, createInvoice } from "@/lib/xendit";
import { createPaymentRequest } from "@/lib/hitpay";
import { createMayaCheckout } from "@/lib/maya";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/paymongo/checkout  { track, plan, subject? }
 *
 * 1. authenticate (cookie session)
 * 2. validate track/plan/subject — the AMOUNT comes from PLANS, never the body
 * 3. write the payments row FIRST (plan, scope, level, subject) and use its id
 *    as the reference_number
 * 4. create the hosted session and hand back its url
 *
 * Nothing here grants access; only the webhook does.
 */
export async function POST(req: NextRequest) {
  const provider = activeProvider();
  if (!provider || process.env.PAYMENTS_PAUSED === "1") {
    return NextResponse.json({ error: "PAUSED" }, { status: 503 });
  }

  let user;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }
  if (!user) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const admin = getAdminClient();

  // Plan, scope, subject and majorship are validated in one place, shared with
  // the manual (GCash / bank) route.
  const resolved = await resolveOrder(admin, body);
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }
  const { planId, plan, track, scope, level, subject, major } = resolved.order;

  const paymentId = crypto.randomUUID();

  const { error: insertError } = await admin.from("payments").insert({
    id: paymentId,
    user_id: user.id,
    track,
    plan: planId,
    scope,
    level,
    subject,
    specialization: major,
    amount: plan.amount,
    currency: "PHP",
    status: "pending",
    provider,
    reference_number: paymentId,
  });
  if (insertError) {
    console.error("paymongo checkout: insert failed", insertError.message);
    return NextResponse.json({ error: "Could not start the checkout. Please try again." }, { status: 500 });
  }

  const origin = (process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin).replace(/\/$/, "");

  // The season ends on exam day; show that date on the PayMongo page when set.
  let examDateLabel: string | null = null;
  if (plan.term === "season") {
    const { data } = await admin
      .from("site_settings")
      .select("value")
      .eq("key", `exam_date_${track}`)
      .maybeSingle();
    const value = (data as { value?: string } | null)?.value;
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      examDateLabel = new Date(`${value}T00:00:00+08:00`).toLocaleDateString("en-PH", {
        month: "long",
        day: "numeric",
        year: "numeric",
      });
    }
  }

  try {
    const session =
      provider === "maya"
        ? await createMayaCheckout({
            paymentId,
            plan: planId,
            track,
            email: user.email,
            origin,
            examDateLabel,
            subject,
            major,
          })
        : provider === "hitpay"
        ? await createPaymentRequest({
            paymentId,
            plan: planId,
            track,
            email: user.email,
            origin,
            examDateLabel,
            subject,
            major,
          })
        : provider === "xendit"
        ? await createInvoice({
            paymentId,
            plan: planId,
            track,
            email: user.email,
            origin,
            examDateLabel,
            subject,
            major,
          })
        : await createCheckoutSession({
      paymentId,
      plan: planId,
      track,
      userId: user.id,
      email: user.email,
            origin,
            examDateLabel,
            subject,
          });

    const { error: updateError } = await admin
      .from("payments")
      .update({ checkout_id: session.id, provider })
      .eq("id", paymentId);
    if (updateError) console.error("paymongo checkout: storing checkout_id failed", updateError.message);

    return NextResponse.json({ id: paymentId, url: session.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    console.error("paymongo checkout failed", message);
    await admin
      .from("payments")
      .update({ status: "failed", failure_note: message.slice(0, 500) })
      .eq("id", paymentId);
    // An unverified store is not an error the student can act on.
    if (/not yet verified|not yet activated|merchant.*not.*(active|enabled)/i.test(message)) {
      return NextResponse.json({ error: "PAUSED" }, { status: 503 });
    }

    // Admins get the provider's own words; students get something readable.
    let detail: string | undefined;
    const { data: prof } = await admin.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
    if (prof?.is_admin) detail = message.slice(0, 400);

    return NextResponse.json(
      {
        error: "The payment provider did not accept the checkout. Please try again in a moment.",
        ...(detail ? { detail } : {}),
      },
      { status: 502 }
    );
  }
}
