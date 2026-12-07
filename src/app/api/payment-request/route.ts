import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { resolveOrder } from "@/lib/order";
import { isPhash, isSha256 } from "@/lib/receipt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const METHODS = ["gcash", "maya", "bank", "other"] as const;

function text(value: unknown, max: number): string | null {
  const v = String(value ?? "").trim();
  return v ? v.slice(0, max) : null;
}

/**
 * POST /api/payment-request
 *
 * The manual path: the student has already sent the money (GCash / Maya / bank)
 * and uploads the receipt. Nothing is granted here — an admin approves it in the
 * dashboard, which calls activate_payment(). The amount and the scope come from
 * PLANS via resolveOrder(), never from the body.
 *
 * Body (JSON):
 *   { track, plan, subject?, major?, level?,
 *     method, reference?, paid_on?, payer_name, payer_contact?, note?,
 *     proof_path, proof_sha256?, proof_phash? }
 *
 * `proof_path` is the object the browser uploaded into the private
 * `payment-proofs` bucket; it must sit under the caller's own folder.
 *
 * `reference` is OPTIONAL on purpose — asking for it is friction and most
 * students skip it. The receipt is fingerprinted in the browser instead
 * (`src/lib/receipt.ts`) and stored here, so the admin can see two accounts
 * filing the same image.
 */
export async function POST(req: NextRequest) {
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

  const resolved = await resolveOrder(admin, body);
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }
  const { order } = resolved;

  const proofPath = text(body.proof_path, 400);
  if (!proofPath || !proofPath.startsWith(`${user.id}/`)) {
    return NextResponse.json(
      { error: "Attach a photo or PDF of your receipt before sending." },
      { status: 400 }
    );
  }

  const method = String(body.method ?? "gcash").toLowerCase();
  if (!(METHODS as readonly string[]).includes(method)) {
    return NextResponse.json({ error: "Unknown payment method." }, { status: 400 });
  }

  const payerName = text(body.payer_name, 120);
  if (!payerName) {
    return NextResponse.json({ error: "Type the name on the account you paid from." }, { status: 400 });
  }

  const reference = text(body.reference, 80);
  // Fingerprints come from the browser; anything malformed is dropped rather
  // than failing an otherwise good order (the admin can re-scan it).
  const proofSha = isSha256(body.proof_sha256) ? body.proof_sha256 : null;
  const proofPhash = isPhash(body.proof_phash) ? body.proof_phash : null;
  const contact = text(body.payer_contact, 120);
  const note = text(body.note, 500);
  const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(String(body.paid_on ?? "")) ? String(body.paid_on) : null;

  // A student cannot queue an endless pile of "I paid" claims; three open ones
  // is already suspicious, and a real buyer only ever needs one.
  const { count } = await admin
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("provider", "manual")
    .eq("status", "pending");
  if ((count ?? 0) >= 3) {
    return NextResponse.json(
      {
        error:
          "You already have 3 payments waiting for review. We will message you as soon as one is checked — send us a note instead of another form.",
      },
      { status: 429 }
    );
  }

  const { data, error } = await admin
    .from("payments")
    .insert({
      user_id: user.id,
      track: order.track,
      plan: order.planId,
      scope: order.scope,
      level: order.level,
      subject: order.subject,
      specialization: order.major,
      amount: order.plan.amount,
      currency: "PHP",
      status: "pending",
      provider: "manual",
      reference_number: reference,
      payment_method: method,
      proof_path: proofPath,
      proof_sha256: proofSha,
      proof_phash: proofPhash,
      proof_scanned_at: proofSha || proofPhash ? new Date().toISOString() : null,
      payer_name: payerName,
      payer_contact: contact,
      customer_note: note,
      raw: {
        source: "manual",
        paid_on: paidOn,
        submitted_at: new Date().toISOString(),
        email: user.email ?? null,
      },
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("payment-request: insert failed", error?.message);
    return NextResponse.json({ error: "Could not save your payment. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ id: data.id, reference: String(data.id).slice(0, 8).toUpperCase() });
}
