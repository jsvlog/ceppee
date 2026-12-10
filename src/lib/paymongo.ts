import crypto from "crypto";

/**
 * PayMongo hosted checkout — the money side of the app.
 *
 * Every plan is priced on the SERVER. The browser only ever sends
 * {track, plan}; the amount comes from PLANS, so a crafted request cannot buy
 * LET for ₱1.
 *
 * All plans are ONE payment for the season: access runs to the track's exam
 * date, or 180 days when none is set. The old 30-day monthly pass was retired —
 * `activate_payment()` still honours any row that already exists, but nothing can
 * create another one.
 *
 * Access is granted by the webhook (POST /api/paymongo/webhook) through
 * activate_payment(); never by the success page.
 */

export type PlanId = "subject" | "beed" | "bsed" | "csec";
export type PlanScope = "track" | "level" | "subject";
export type PlanTrack = "CSE" | "LET";

/**
 * The four products, priced here and nowhere else.
 *
 *   subject  P230  ONE LET subject / majorship, until the exam date
 *   beed     P300  every elementary LET paper, until the exam date
 *   bsed     P450  every secondary LET paper, until the exam date
 *   csec     P400  every CSE paper, until the exam date
 *
 * CSE is sold as ONE product only (csec, ₱400, whole track). The ₱230
 * per-category pass was withdrawn for CSE in Dec 2026 — `subject` no longer
 * lists CSE in `tracks`, so resolveOrder() refuses it even if a crafted request
 * asks. LET keeps the per-paper pass.
 *
 * `scope` tells activate_payment() how wide the grant is; it is repeated into
 * the payments row so an old order can always be re-read.
 */
export interface Plan {
  id: PlanId;
  /** Pesos, for display. */
  price: number;
  /** Centavos, what PayMongo is told. 230 pesos = 23000. */
  amount: number;
  scope: PlanScope;
  /** Which tracks this plan may be sold for. */
  tracks: PlanTrack[];
  /** Fixed level for level-scoped plans. */
  level?: "elementary" | "secondary";
  /** True when the buyer has to name a subject (or CSE category). */
  needsSubject?: boolean;
  /** "season" = until the exam date; a number = that many days. Everything sold now is "season". */
  term: "season" | number;
  label: string;
  blurb: string;
}

export const PLANS: Record<PlanId, Plan> = {
  beed: {
    id: "beed",
    price: 300,
    amount: 30000,
    scope: "level",
    tracks: ["LET"],
    level: "elementary",
    term: "season",
    label: "Complete BEED",
    blurb: "Every elementary paper — Gen Ed, Prof Ed and your specialization. Until exam day.",
  },
  bsed: {
    id: "bsed",
    price: 450,
    amount: 45000,
    scope: "level",
    tracks: ["LET"],
    level: "secondary",
    term: "season",
    label: "Complete BSED",
    blurb: "Every secondary paper — Gen Ed, Prof Ed and your major. Until exam day.",
  },
  csec: {
    id: "csec",
    price: 400,
    amount: 40000,
    scope: "track",
    tracks: ["CSE"],
    term: "season",
    label: "Complete CSE",
    blurb: "Every CSE category, all 202 sets' worth of practice. Until exam day.",
  },
  subject: {
    id: "subject",
    price: 230,
    amount: 23000,
    scope: "subject",
    // LET only. CSE has a single product (csec), so a CSE category pass cannot
    // be created any more; legacy CSE subject rows still grant what they did.
    tracks: ["LET"],
    needsSubject: true,
    term: "season",
    label: "One subject",
    blurb: "Only the paper you need, unlocked until exam day.",
  },
};

/** What can be sold for a track, in the order the pricing page shows it. */
export function plansFor(track: PlanTrack): PlanId[] {
  return track === "CSE" ? ["csec"] : ["beed", "bsed", "subject"];
}

export function isPlanId(v: unknown): v is PlanId {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(PLANS, v);
}

export function isTrack(v: unknown): v is "CSE" | "LET" {
  return v === "CSE" || v === "LET";
}

export const PAYMONGO_API = () => process.env.PAYMONGO_API_BASE?.replace(/\/$/, "") || "https://api.paymongo.com";

export function paymongoConfigured(): boolean {
  return Boolean(process.env.PAYMONGO_SECRET_KEY);
}

function authHeader(): string {
  const key = process.env.PAYMONGO_SECRET_KEY;
  if (!key) throw new Error("PAYMONGO_SECRET_KEY is not set");
  return "Basic " + Buffer.from(`${key}:`).toString("base64");
}

export interface CheckoutArgs {
  paymentId: string;
  plan: PlanId;
  track: PlanTrack;
  userId: string;
  email?: string | null;
  origin: string;
  examDateLabel?: string | null;
  /** The subject / CSE category for the P230 plan. */
  subject?: string | null;
}

/** Creates the hosted checkout session and returns its id + url. */
export async function createCheckoutSession(args: CheckoutArgs): Promise<{ id: string; url: string }> {
  const plan = PLANS[args.plan];
  const base = args.track === "CSE" ? "CSE Review" : "LET Review";
  const what =
    plan.scope === "subject"
      ? ` — ${args.subject ?? "One subject"}`
      : plan.scope === "level"
        ? ` — ${plan.label}`
        : ` — ${plan.label}`;
  const until =
    plan.term === "season"
      ? args.examDateLabel
        ? ` (until ${args.examDateLabel})`
        : " (until exam day)"
      : ` (${plan.term} days)`;
  const itemName = `${base}${what}${until}`;

  const res = await fetch(`${PAYMONGO_API()}/v2/checkout_sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: authHeader() },
    body: JSON.stringify({
      data: {
        attributes: {
          line_items: [
            { name: itemName, amount: plan.amount, currency: "PHP", quantity: 1 },
          ],
          payment_method_types: ["card", "gcash", "qrph", "maya"],
          success_url: `${args.origin}/payment/success?ref=${args.paymentId}`,
          cancel_url: `${args.origin}/pricing?cancelled=1`,
          reference_number: args.paymentId,
          description: `Teacher Ceppee Review — ${args.track} ${plan.label}${args.subject ? ` (${args.subject})` : ""}`,
          send_email_receipt: true,
          show_description: true,
          metadata: {
            payment_id: args.paymentId,
            user_id: args.userId,
            track: args.track,
            plan: args.plan,
            scope: plan.scope,
            ...(args.subject ? { subject: args.subject } : {}),
          },
          ...(args.email
            ? { billing: { name: "", email: args.email, phone: "" } }
            : {}),
        },
      },
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`PayMongo ${res.status}: ${text.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    data?: { id?: string; attributes?: { checkout_url?: string } };
  };
  const id = json.data?.id;
  const url = json.data?.attributes?.checkout_url;
  if (!id || !url) throw new Error("PayMongo returned no checkout_url");
  return { id, url };
}

/**
 * `Paymongo-Signature: t=<unix>,te=<test sig>,li=<live sig>` — HMAC-SHA256 over
 * "<t>.<raw body>" with the endpoint's whsk_ secret. Uses the RAW body, so the
 * route must read req.text() before anything parses it.
 */
export function verifyWebhook(rawBody: string, header: string | null): boolean {
  const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
  if (!secret || !header) return false;

  const parts = Object.fromEntries(
    header
      .split(",")
      .map((chunk) => chunk.trim().split("=", 2))
      .filter((kv) => kv.length === 2)
      .map(([k, v]) => [k, v])
  ) as Record<string, string>;

  const timestamp = parts.t;
  if (!timestamp) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");

  for (const candidate of [parts.te, parts.li]) {
    if (!candidate) continue;
    const a = Buffer.from(candidate, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  return false;
}

/** Sign a body the way PayMongo does — used by the tests, not by the app. */
export function signWebhookForTest(rawBody: string, secret: string, timestamp = Math.floor(Date.now() / 1000)) {
  const sig = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `t=${timestamp},te=${sig},li=${sig}`;
}
