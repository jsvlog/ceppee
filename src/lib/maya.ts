import { PLANS, type PlanId, type PlanTrack } from "./paymongo";

/**
 * Maya Checkout (Maya Business) — the fourth set of rails, and the one the owner
 * can actually open: a Maya Business account already exists, so the only missing
 * paperwork is nothing at all.
 *
 *   checkout -> POST /checkout/v1/checkouts     Basic auth, PUBLIC key, PESOS
 *   status   -> GET  /payments/v1/payments/{id} Basic auth, SECRET key
 *   webhook  -> JSON + X-Maya-Webhook-Signature / -Timestamp headers
 *
 * Maya's webhook is RSA-signed with two rotating public keys and IP-allowlisted,
 * which is harder to get right than HitPay's shared HMAC. So the webhook handler
 * never trusts the body: it re-reads the payment with the secret key and checks
 * the amount here. Forging a callback cannot grant access.
 *
 * Amounts: `payments.amount` is centavos, Maya speaks pesos. Convert ONLY at this
 * boundary and assert the peso number in tests — 14900 pesos charges a student
 * P14,900.
 */

export const MAYA_API = () =>
  process.env.MAYA_API_BASE?.replace(/\/$/, "") || "https://pg.paymaya.com";

/** Maya needs both: the public key creates a checkout, the secret key reads it. */
export function mayaConfigured(): boolean {
  return Boolean(process.env.MAYA_PUBLIC_KEY && process.env.MAYA_SECRET_KEY);
}

function authHeader(key: string | undefined, name: string): string {
  if (!key) throw new Error(`${name} is not set`);
  return "Basic " + Buffer.from(`${key}:`).toString("base64");
}

export interface MayaArgs {
  paymentId: string;
  plan: PlanId;
  track: PlanTrack;
  email?: string | null;
  origin: string;
  examDateLabel?: string | null;
  subject?: string | null;
  major?: string | null;
}

/** Creates a hosted checkout and returns { checkoutId (=payment id), redirectUrl }. */
export async function createMayaCheckout(args: MayaArgs): Promise<{ id: string; url: string }> {
  const plan = PLANS[args.plan];
  const what = args.major ?? args.subject ?? plan.label;
  const term =
    plan.term === "season"
      ? args.examDateLabel
        ? `until ${args.examDateLabel}`
        : "until exam day"
      : `${plan.term} days`;
  const purpose = `Teacher Ceppee · ${args.track} ${plan.label} — ${what} (${term})`;

  const body = {
    // pesos, two decimals. NOT plan.amount (centavos).
    totalAmount: { value: plan.price, currency: "PHP" },
    requestReferenceNumber: args.paymentId, // our payments.id, max 36 chars
    redirectUrl: {
      success: `${args.origin}/payment/success?ref=${args.paymentId}`,
      failure: `${args.origin}/pricing?cancelled=1`,
      cancel: `${args.origin}/pricing?cancelled=1`,
    },
    items: [{ name: purpose, quantity: 1, totalAmount: { value: plan.price, currency: "PHP" } }],
    ...(args.email ? { buyer: { contact: { email: args.email } } } : {}),
  };

  const res = await fetch(`${MAYA_API()}/checkout/v1/checkouts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: authHeader(process.env.MAYA_PUBLIC_KEY, "MAYA_PUBLIC_KEY"),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Maya checkout failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const json = (await res.json()) as { checkoutId?: string; redirectUrl?: string };
  if (!json.checkoutId || !json.redirectUrl) {
    throw new Error("Maya checkout: missing checkoutId or redirectUrl");
  }
  return { id: json.checkoutId, url: json.redirectUrl };
}

export interface MayaPayment {
  id: string;
  status: string;
  paid: boolean;
  /** Pesos, as Maya reports them. Null when the payload omits the field. */
  amount: number | null;
  method: string | null;
}

/** Authoritative read of one payment. Null means Maya has never heard of it. */
export async function mayaPayment(paymentId: string): Promise<MayaPayment | null> {
  const res = await fetch(`${MAYA_API()}/payments/v1/payments/${encodeURIComponent(paymentId)}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: authHeader(process.env.MAYA_SECRET_KEY, "MAYA_SECRET_KEY"),
    },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Maya payment lookup failed (${res.status})`);
  const json = (await res.json()) as {
    id?: string;
    status?: string;
    isPaid?: boolean;
    amount?: number | string;
    fundSource?: { type?: string };
  };
  const status = String(json.status ?? "").toUpperCase();
  return {
    id: json.id ?? paymentId,
    status,
    paid: json.isPaid === true || ["PAYMENT_SUCCESS", "CAPTURED", "DONE"].includes(status),
    amount: json.amount == null ? null : Number(json.amount),
    method: json.fundSource?.type ?? null,
  };
}

/** Maya status string -> the three states the rest of the app understands. */
export function mayaState(status: string): "paid" | "pending" | "expired" | "unknown" {
  const s = status.toUpperCase();
  if (["PAYMENT_SUCCESS", "CAPTURED", "DONE"].includes(s)) return "paid";
  if (
    [
      "PENDING_TOKEN",
      "PENDING_PAYMENT",
      "FOR_AUTHENTICATION",
      "AUTHENTICATING",
      "AUTH_SUCCESS",
      "PAYMENT_PROCESSING",
      "AUTHORIZED",
    ].includes(s)
  ) {
    return "pending";
  }
  if (
    [
      "PAYMENT_FAILED",
      "AUTH_FAILED",
      "PAYMENT_EXPIRED",
      "PAYMENT_CANCELLED",
      "VOIDED",
      "REFUNDED",
      "CAPTURE_HOLD_EXPIRED",
    ].includes(s)
  ) {
    return "expired";
  }
  return "unknown";
}

/** For the reconcile job. Never throws — one outage must not fail the whole cron. */
export async function mayaStatus(
  paymentId: string
): Promise<"paid" | "pending" | "expired" | "unknown"> {
  try {
    const p = await mayaPayment(paymentId);
    return p ? mayaState(p.status) : "unknown";
  } catch {
    return "unknown";
  }
}
