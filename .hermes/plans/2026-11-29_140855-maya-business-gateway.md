# Maya Business (Maya Checkout) as the primary gateway — decision + implementation plan

## Goal

Answer "can we use Maya Business instead of HitPay, and what are the cons?", then add **Maya
Checkout as a fourth payment provider** behind the existing `activeProvider()` switch so the
owner can flip gateways with one env var — with no sandbox account, no code rewrite, and no
risk to the live HitPay path.

---

## 1. The answer first (read this before any code)

**Yes, Maya Business is a viable alternative — and it fixes the specific thing that blocked
HitPay, but not in the way you'd expect.**

Maya Checkout does not require you to *already have* a business bank account. It requires a
**Maya Business Manager** account (DTI + BIR 2303 + valid ID) and a **settlement account**,
which can be a **Maya Business Deposit** account: fully online, no branch visit, DTI + selfie
+ T&C, **up to 3 business days** to activate. That is a *business bank account you can open
from your phone*, using the papers you already have. HitPay's "business bank proof" is a
statement/certificate from a bank that will usually ask a brand-new sole proprietor for
6 months of operations, a barangay permit and a minimum deposit — that is the wall you hit.

So the trade is:

| | HitPay (today) | Maya Business |
|---|---|---|
| Why the wall | asks for **proof of an existing business bank account** | asks for a **settlement account you open with them** (Maya Business Deposit) |
| Sole proprietor on DTI + BIR 2303 | yes | yes |
| Self-serve go-live | yes (key issued immediately, 403 until review) | **no** — Business Manager approval + Relationship Manager "go-live checklist" + pilot signoff |
| Sandbox | separate sandbox account, **no GCash**, SGD-only, peso checkouts never complete | sandbox **API keys inside Business Manager** (Maya Checkout only) + public test keys + test cards |
| QR Ph on ₱149 | 1% **or ₱20 flat** (the flat fee is charged) → you keep ₱129 | **1.6% online** → you keep ₱146.62 |
| GCash on ₱149 | 2.3% → ₱145.57 | 2.0% → ₱146.02 |
| Card on ₱149 | 3% + ₱15 → ₱129.53 | 3.5% + ₱10 → ₱133.78 |
| Card on ₱499 | 3% + ₱15 → ₱469.03 | 3.5% + ₱10 → ₱471.53 |
| Payout timing | wallets T+1, cards T+7 | RM/term-sheet dependent (T+1 quoted in marketing) |
| Webhook trust | HMAC-SHA256 over the raw body with a salt (easy, strong) | RSA-SHA256 signature v1 with 2 rotating public keys + timestamp + **IP allowlist** |

Fee arithmetic (all computed, not estimated):

```
Maya QR Ph 1.6%     P149  fee  2.38  keep 146.62 | P299 fee  4.78 keep 294.22 | P399 fee  6.38 keep 392.62 | P499 fee  7.98 keep 491.02
Maya wallet 1.0%    P149  fee  1.49  keep 147.51 | P299 fee  2.99 keep 296.01 | P399 fee  3.99 keep 395.01 | P499 fee  4.99 keep 494.01
Maya GCash 2.0%     P149  fee  2.98  keep 146.02 | P299 fee  5.98 keep 293.02 | P399 fee  7.98 keep 391.02 | P499 fee  9.98 keep 489.02
Maya card 3.5%+10   P149  fee 15.21  keep 133.78 | P299 fee 20.47 keep 278.53 | P399 fee 23.97 keep 375.03 | P499 fee 27.47 keep 471.53
HitPay GCash 2.3%   P149  fee  3.43  keep 145.57 | HitPay QRPh max(1%,20): keep 129.00 / 279.00 / 379.00 / 479.00
```

**The cons, plainly (this is the part you asked for):**

1. **It is not a self-serve gateway.** Approval is a KYC review plus a Relationship Manager who
   runs a "go-live checklist" and wants a production pilot with real cards and a final signoff.
   Budget days-to-weeks, and expect to talk to a person. HitPay gave you a key the same day.
2. **"No business bank account needed" is only half true.** Settlement lands in a Maya account
   or a bank account Maya recognises. Practically that means opening Maya Business Deposit
   (free, online, up to 3 business days) — so your money sits inside Maya Bank, not BDO/BPI.
   That is fine for collecting fees, less fine if you want the cash in a traditional bank
   without an extra transfer.
3. **Cards got more expensive on the small ticket.** 3.5% + ₱10 eats 10.2% of the ₱149 monthly
   pass. QR Ph is where Maya wins; cards are a loss leader on the monthly plan.
4. **QR Ph's real rate is ambiguous.** Maya's pricing page says "1.0%" but its own QR Ph page
   says **1.6% for online solutions** (Checkout, Payment Links, Invoice). Plan on 1.6% and
   confirm in the term sheet. The 1.0% figure is the offline/terminal rate.
5. **Webhooks are not salt-signed.** They are RSA-SHA256 signed with two rotating public keys,
   *plus* IP allowlisting (`18.138.50.235`, `3.1.207.200`). Vercel can't fire a firewall rule at
   an inbound app route, and the flatten-then-sort signing string is easy to get subtly wrong —
   a wrong verifier silently rejects every payment. Mitigation in this plan: **never trust the
   webhook alone**; re-fetch the payment from Maya with the secret key and confirm amount +
   `PAYMENT_SUCCESS` before activating. That is authoritative and cannot be forged.
6. **Weak retry budget.** Only 4 delivery attempts (immediately, +5m, +15m, +45m), then it is
   marked failed. The daily reconcile cron becomes mandatory, not nice-to-have.
7. **Money units differ from everything else in the app.** Maya takes and returns **pesos**
   (`149.00`); `payments.amount` is **centavos** (`14900`). Same bug class that already bit the
   Xendit/HitPay adapters.
8. **Checkout sessions expire in 1 hour**, keys are shown once, and the docs sit across two
   account generations (Maya Manager 1.0 vs Maya Business Manager) with legacy `CHECKOUT_*`
   events that are superseded by `PAYMENT_*`. Easy to copy the wrong sample.
9. **Rate is a "starting rate".** Bonuses/volume/term-sheet can change the MDR; Maya's T&Cs
   allow changing it during the agreement. Nothing is locked until you sign.
10. **Vendor concentration.** The bank account, the wallet, the gateway and the payout all
    become Maya. HitPay stays in the code as the fallback precisely for this reason.

**Recommendation:** do both, in parallel, and do not cancel anything.
- Keep the HitPay integration exactly as it is (it works, one env var away).
- Send HitPay **one** email asking whether a bank certificate in the sole proprietor's own name
  satisfies "business bank proof" — that is a 15-minute question that could unblock you today.
- Start the Maya Business signup + Business Deposit now (the slow part is theirs, not ours).
- Build the Maya adapter now (~200 lines, mirroring three existing adapters, testable without an
  account). It costs one session and removes the single-point-of-failure.

---

## 2. Current context / assumptions (for an implementer with zero context)

Repo: `D:\hermes project\teacher ceppee` — Next.js 16 App Router, Tailwind 4, Supabase project
`shobpgxcopycrlrvgobh`, live at `https://www.teacherceppee.com` (always use `www`).

Three gateways already share one code path. **Do not refactor them.**

- `src/lib/xendit.ts` → `activeProvider()` ladder: `HITPAY_API_KEY` → `XENDIT_SECRET_KEY` →
  `PAYMONGO_SECRET_KEY`. Adding Maya means one more rung at the top.
- `src/lib/hitpay.ts`, `src/lib/paymongo.ts` → per-provider `createX()` + `status`.
- `src/app/api/paymongo/checkout/route.ts` → authenticates, validates plan/track/subject
  against `PLANS`, writes the `payments` row **first** (its uuid is the provider reference),
  then dispatches to the provider and returns `{ id, url }`. NOTE: it currently hardcodes
  `provider: "paymongo"` on insert and fixes it in a later update — this plan corrects that.
- `src/app/api/paymongo/webhook/route.ts` → dispatches on a **request header**
  (`Hitpay-Signature` → HitPay, `x-callback-token` → Xendit, else PayMongo HMAC). Only
  `activate_payment()` grants access.
- `src/app/api/paymongo/reconcile/route.ts` → per-`row.provider` status poll; cron daily 02:00
  from `vercel.json`, authorised by `CRON_SECRET`.
- `src/app/api/paymongo/status/route.ts` → cosmetic poll for `/payment/success`. Provider-agnostic.
- `src/lib/paymongo.ts` → `PLANS` (`price` pesos, `amount` centavos, `scope`, `term`).
- `payments` table (`supabase/paymongo.sql`): `provider text` (no CHECK constraint, so `'maya'`
  needs no migration), `checkout_id text` with a **unique** partial index, `amount` centavos.

Maya facts this plan is built on (from `developers.maya.ph`, read 2026-11-29):

- Create Checkout: `POST {base}/checkout/v1/checkouts`, **Basic auth with the PUBLIC key**.
  Body needs `totalAmount {value, currency}`, `requestReferenceNumber` (1–36 chars),
  `redirectUrl {success, failure, cancel}`, optional `items`, optional `buyer.contact.email`.
  Response: `{ checkoutId, redirectUrl }`. `checkoutId` **is** the payment id.
- Retrieve payment: `GET {base}/payments/v1/payments/{paymentId}`, **Basic auth with the SECRET
  key**. Returns `{ id, status, isPaid, amount, currency, requestReferenceNumber, fundSource }`.
- Statuses: `PAYMENT_SUCCESS` / `CAPTURED` = paid; `PENDING_TOKEN`, `PENDING_PAYMENT`,
  `FOR_AUTHENTICATION`, `AUTHENTICATING`, `AUTH_SUCCESS`, `PAYMENT_PROCESSING`, `AUTHORIZED` =
  pending; `PAYMENT_FAILED`, `AUTH_FAILED`, `PAYMENT_EXPIRED`, `PAYMENT_CANCELLED`, `VOIDED`,
  `REFUNDED`, `CAPTURE_HOLD_EXPIRED` = dead.
- Webhook headers: `X-Maya-Webhook-Signature` (`nonce=…,v1=…`), `X-Maya-Webhook-Timestamp`
  (unix **milliseconds**). Payload carries `id`, `paymentStatus`, `amount`, `fundSource`,
  `createdAt`, `updatedAt`.
- Bases: sandbox `https://pg-sandbox.paymaya.com`, production `https://pg.paymaya.com`.
- Public sandbox keys exist for anyone (e.g. `pk-Z0OSzLvIcOI2UIvDhdTGVVfRSSeiGStnceqwUE7n0Ah` /
  `sk-X8qolYjy62kIzEbr0QRK1h4b4KDVHaNcwMYk39jInSl`) with test cards
  `4123450131001381` / `5123456789012346`, CVV `111`/`123`, exp 12/2030. **Shared with the
  world — dev only, never in Vercel, never in a commit.**

Assumptions:
- Node 24 is installed on this box (`node --version` → `v24.12.0`), so `node --test` and TS type
  stripping both work.
- `QUESTION BANK` and `READING MATERIALS` live **beside** the project:
  `D:\hermes project\QUESTION BANK`, not inside it.
- The owner types secrets into Vercel himself; nothing in this plan writes a live key anywhere.

---

## 3. Architecture / proposed approach

Add `src/lib/maya.ts` that speaks Maya Checkout v1 in **pesos** and exposes the same three
shapes the other adapters expose (create → `{id, url}`, status → paid/pending/expired, and a
payment-confirm helper). Wire it into the four existing seams with four small edits:
`activeProvider()` (Maya first, because setting both keys *is* the switch), the checkout
dispatch, the webhook header branch, and the reconcile branch. Because the webhook is only
salt-signed in HitPay, the Maya handler **re-fetches the payment from Maya with the secret key
and verifies amount + status before activating** — so a forged callback can never grant access.

---

## 4. Step-by-step tasks

Work in `D:\hermes project\teacher ceppee`. Every code task is red → green → commit.
Run commands from git-bash.

### T1 — Write the failing contract test

Create `tests/maya-provider.test.mjs` (source-level assertions, same style as
`tests/site-copy.test.mjs`, no dependencies):

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

test("maya lib speaks checkout/v1 with both keys", () => {
  const src = read("src/lib/maya.ts");
  assert.match(src, /MAYA_PUBLIC_KEY/);
  assert.match(src, /MAYA_SECRET_KEY/);
  assert.match(src, /\/checkout\/v1\/checkouts/);
  assert.match(src, /\/payments\/v1\/payments\//);
});

test("maya wins the provider ladder", () => {
  const src = read("src/lib/xendit.ts");
  const maya = src.indexOf('return "maya"');
  const hitpay = src.indexOf('return "hitpay"');
  assert.ok(maya > 0, "activeProvider must be able to return maya");
  assert.ok(maya < hitpay, "maya must be checked before hitpay");
});

test("checkout dispatches to maya and stores the real provider", () => {
  const src = read("src/app/api/paymongo/checkout/route.ts");
  assert.match(src, /provider === "maya"/);
  assert.match(src, /createMayaCheckout/);
  assert.doesNotMatch(src, /provider: "paymongo"/, "the insert must not hardcode paymongo");
});

test("webhook routes maya by its signature header", () => {
  const src = read("src/app/api/paymongo/webhook/route.ts");
  assert.match(src, /x-maya-webhook-signature/);
  assert.match(src, /handleMaya/);
  assert.match(src, /mayaPayment/);
});

test("reconcile knows maya", () => {
  const src = read("src/app/api/paymongo/reconcile/route.ts");
  assert.match(src, /row\.provider === "maya"/);
  assert.match(src, /mayaStatus/);
});

test("env example documents the maya keys", () => {
  const src = read(".env.example");
  for (const key of ["MAYA_PUBLIC_KEY", "MAYA_SECRET_KEY", "MAYA_API_BASE"]) {
    assert.ok(src.includes(key), `.env.example must mention ${key}`);
  }
});
```

Verify it fails, with the **exact** expected shape (6 failures, one per test, ENOTDIR/ENOENT
`src/lib/maya.ts` first):

```bash
node --test tests/maya-provider.test.mjs
# expect: "fail 6" at the bottom and a non-zero exit code
```

Expected (`tail`): `# fail 6` / `# pass 0`.

Commit: `git add tests/maya-provider.test.mjs && git commit -m "test(payments): pin the Maya Checkout contract"`

### T2 — `src/lib/maya.ts`

Create the file exactly:

```ts
import { PLANS, type PlanId, type PlanTrack } from "./paymongo";

/**
 * Maya Checkout (Maya Business) — the fourth set of rails.
 *
 *   checkout -> POST /checkout/v1/checkouts  (Basic auth, PUBLIC key, PESOS)
 *   status   -> GET  /payments/v1/payments/{id} (Basic auth, SECRET key)
 *
 * Maya's webhook is RSA-signed with two rotating public keys and IP-allowlisted,
 * which is harder to get right than a shared HMAC. So the webhook handler never
 * trusts the body: it re-reads the payment with the secret key and checks the
 * amount here. Forging a callback can therefore not grant access.
 *
 * Amounts: `payments.amount` is centavos, Maya speaks pesos. Convert ONLY at
 * this boundary and assert the peso number in tests — 14900 pesos charges a
 * student P14,900.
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
    items: [
      { name: purpose, quantity: 1, totalAmount: { value: plan.price, currency: "PHP" } },
    ],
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

/** For the reconcile job. Never throws — an outage must not fail the whole cron. */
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
```

Verify:

```bash
npx tsc -p tsconfig.json --noEmit      # expect: no output, exit 0
node --test tests/maya-provider.test.mjs   # expect: fail 5 (the ladder is not wired yet)
```

Commit: `git commit -am "feat(payments): add the Maya Checkout adapter"`

### T3 — Put Maya at the top of the provider ladder

Edit `src/lib/xendit.ts`, function `activeProvider` (currently around lines 22–29). Replace:

```ts
/** "xendit" when its key is set — it wins because it can actually be opened today. */
export function activeProvider(): "hitpay" | "xendit" | "paymongo" | null {
  if (process.env.HITPAY_API_KEY) return "hitpay";
  if (process.env.XENDIT_SECRET_KEY) return "xendit";
  if (process.env.PAYMONGO_SECRET_KEY) return "paymongo";
  return null;
}
```

with:

```ts
/**
 * Which gateway takes the money. First match wins.
 *
 * Maya is first on purpose: setting both Maya keys in Vercel IS the switch-over,
 * and deleting them puts HitPay straight back. Nothing else has to change.
 */
export function activeProvider(): "maya" | "hitpay" | "xendit" | "paymongo" | null {
  if (process.env.MAYA_PUBLIC_KEY && process.env.MAYA_SECRET_KEY) return "maya";
  if (process.env.HITPAY_API_KEY) return "hitpay";
  if (process.env.XENDIT_SECRET_KEY) return "xendit";
  if (process.env.PAYMONGO_SECRET_KEY) return "paymongo";
  return null;
}
```

Verify:

```bash
node --test tests/maya-provider.test.mjs   # expect: fail 4
```

### T4 — Dispatch checkout to Maya, and stop hardcoding `"paymongo"`

Edit `src/app/api/paymongo/checkout/route.ts`.

1. Add the import under the existing HitPay import:

```ts
import { createMayaCheckout } from "@/lib/maya";
```

2. Change the `payments` insert from `provider: "paymongo",` to `provider,` — the row must
   record the gateway that actually created the session, because reconcile reads it later.
   The block becomes:

```ts
    scope,
    level,
    subject,
    specialization: major,
    amount: plan.amount,
    currency: "PHP",
    status: "pending",
    provider,
    reference_number: paymentId,
```

3. Extend the dispatch chain (keep the existing branches untouched). The new first branch:

```ts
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
```

4. In the trailing `catch`, add Maya's unverified-account sentence to the pause matcher so a
   not-yet-approved merchant shows students "payments open in a few days" instead of a 502:

```ts
    if (/not yet verified|not yet activated|merchant.*not.*(active|enabled)/i.test(message)) {
      return NextResponse.json({ error: "PAUSED" }, { status: 503 });
    }
```

Verify:

```bash
npx tsc -p tsconfig.json --noEmit           # expect exit 0
node --test tests/maya-provider.test.mjs    # expect: fail 3
```

Commit: `git commit -am "feat(payments): route checkout through Maya when its keys are set"`

### T5 — Handle Maya webhooks (and never trust them on their own)

Edit `src/app/api/paymongo/webhook/route.ts`.

1. Imports:

```ts
import { mayaPayment } from "@/lib/maya";
```

2. First dispatch, immediately after `const raw = await req.text();` and **before** the HitPay
   branch:

```ts
  // Maya Checkout: JSON body, RSA signature + timestamp headers. The body is not
  // trusted on its own — handleMaya() re-reads the payment from Maya with the
  // secret key before activating anything.
  const mayaSignature = req.headers.get("x-maya-webhook-signature");
  if (mayaSignature) {
    return handleMaya(req, raw, mayaSignature);
  }
```

3. Append the handler at the end of the file:

```ts
/**
 * Maya Checkout event: JSON { id, paymentStatus, amount, fundSource, ... }.
 * `id` is the payment id, which is the same value we stored as `checkout_id`.
 *
 * Two independent gates:
 *  1. timestamp freshness (replay window), and
 *  2. a server-side re-read of the payment with the SECRET key, checking that Maya
 *     itself says PAYMENT_SUCCESS and that the amount covers the order. A forged
 *     body can at most trigger a lookup for one of our own orders, which is inert.
 *
 * `signature` is accepted but not verified by default: Maya's verification is
 * RSA-SHA256 over a flattened, sorted, `&`-joined payload plus the nonce, with two
 * rotating public keys — it is easy to get subtly wrong and a wrong verifier
 * rejects every real payment. Set MAYA_VERIFY_SIGNATURE=1 (T10) once a captured
 * production payload confirms the algorithm.
 */
async function handleMaya(req: NextRequest, raw: string, signature: string) {
  const stamp = Number(req.headers.get("x-maya-webhook-timestamp") ?? 0);
  // Milliseconds. 10 minutes, not 5: Maya retries up to 45 minutes later and may
  // re-stamp the retry.
  if (stamp > 0 && Math.abs(Date.now() - stamp) > 10 * 60 * 1000) {
    console.warn("maya webhook: stale timestamp", stamp);
    return NextResponse.json({ ok: false, error: "stale webhook" }, { status: 401 });
  }

  let event: {
    id?: string;
    paymentStatus?: string;
    status?: string;
    amount?: number | string;
    requestReferenceNumber?: string;
    fundSource?: { type?: string };
  };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, error: "bad json" }, { status: 400 });
  }

  const state = String(event.paymentStatus ?? event.status ?? "").toUpperCase();
  if (state !== "PAYMENT_SUCCESS") {
    // Acknowledge everything we cannot act on; Maya retries non-2xx four times.
    return NextResponse.json({ ok: true, ignored: state || "unknown" });
  }

  const providerId = event.id;
  if (
    !providerId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(providerId)
  ) {
    // Never let a non-uuid reach .eq() on a uuid column: PostgREST raises
    // "invalid input syntax for type uuid" -> 500 -> retry storm.
    return NextResponse.json({ ok: true, ignored: "not one of ours" });
  }

  const admin = getAdminClient();
  const { data: row, error: readError } = await admin
    .from("payments")
    .select("id, amount, status")
    .or(`id.eq.${providerId},checkout_id.eq.${providerId}`)
    .maybeSingle();
  if (readError) {
    console.error("maya webhook: lookup failed", readError.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  if (!row) {
    console.warn(`maya webhook: unknown payment ${providerId}`);
    return NextResponse.json({ ok: true, ignored: "unknown payment" });
  }
  if (row.status === "paid") {
    return NextResponse.json({ ok: true, ignored: "already paid" });
  }

  let confirmed;
  try {
    confirmed = await mayaPayment(providerId);
  } catch (err) {
    // Treat an unreachable Maya as retryable — the reconcile job is the second net.
    console.error("maya webhook: provider lookup failed", err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  if (!confirmed || !confirmed.paid) {
    return NextResponse.json({ ok: true, ignored: "provider says not paid" });
  }
  if (confirmed.amount != null && Math.round(confirmed.amount * 100) < Number(row.amount)) {
    console.error("maya webhook: amount mismatch", providerId, confirmed.amount, row.amount);
    return NextResponse.json({ ok: false, error: "amount mismatch" }, { status: 400 });
  }

  const { error: actError } = await admin.rpc("activate_payment", {
    p_payment_id: row.id, // our uuid, not Maya's id
    p_provider_ref: providerId,
    p_method: confirmed.method,
    p_raw: event,
  });
  if (actError) {
    console.error("maya webhook: activation failed", actError.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  return NextResponse.json({ ok: true, payment: row.id, activated: true, signature: !!signature });
}
```

Verify:

```bash
npx tsc -p tsconfig.json --noEmit           # expect exit 0
node --test tests/maya-provider.test.mjs    # expect: fail 2
```

Commit: `git commit -am "feat(payments): accept Maya webhooks, confirmed server-side"`

### T6 — Teach the reconcile job about Maya

Edit `src/app/api/paymongo/reconcile/route.ts`.

1. Import:

```ts
import { mayaStatus } from "@/lib/maya";
```

2. Add a branch as the first case in the `for (const row of pending ?? [])` loop, above the
   `row.provider === "hitpay"` branch:

```ts
      // Maya Checkout only retries a webhook 4 times inside ~45 minutes, so a
      // missed event is a real possibility. Ask Maya directly instead.
      if (row.provider === "maya") {
        const state = await mayaStatus(row.checkout_id);
        if (state === "paid") {
          const { error: actError } = await admin.rpc("activate_payment", {
            p_payment_id: row.id,
            p_provider_ref: row.checkout_id,
            p_method: null,
            p_raw: { source: "reconcile", provider: "maya" },
          });
          results.push({ id: row.id, outcome: actError ? `activate failed: ${actError.message}` : "activated" });
        } else if (state === "expired") {
          await admin
            .from("payments")
            .update({ status: "cancelled", failure_note: "maya checkout expired" })
            .eq("id", row.id)
            .eq("status", "pending");
          results.push({ id: row.id, outcome: "expired" });
        } else {
          results.push({ id: row.id, outcome: state });
        }
        continue;
      }
```

Verify:

```bash
npx tsc -p tsconfig.json --noEmit           # expect exit 0
node --test tests/maya-provider.test.mjs    # expect: fail 1
```

Commit: `git commit -am "feat(payments): reconcile Maya orders the webhook missed"`

### T7 — Document the env vars

Edit `.env.example`, directly above the `HITPAY_API_KEY` block:

```
# Maya Checkout (Maya Business). Both keys are required; setting them switches
# the live checkout to Maya. Public key creates the checkout, secret key reads it.
MAYA_PUBLIC_KEY=
MAYA_SECRET_KEY=
# MAYA_API_BASE=https://pg-sandbox.paymaya.com   # sandbox; code defaults to production
# MAYA_VERIFY_SIGNATURE=1                        # only after a real payload is captured
```

Verify:

```bash
node --test tests/maya-provider.test.mjs    # expect: pass 6, exit 0
node --test tests/*.test.mjs                # expect: pass for every file, 0 failures
```

Commit: `git commit -am "docs(payments): document the Maya env vars"`

### T8 — A mock Maya so the adapter is testable without an account

Create `D:\hermes project\QUESTION BANK\_tools\mock_maya.py`:

```python
"""Stand-in for Maya Checkout, so the adapter can be tested without an account.

    PORT=4040 python mock_maya.py
    POST /checkout/v1/checkouts          -> {checkoutId, redirectUrl}
    GET  /payments/v1/payments/<id>      -> payment object
    POST /__pay/<id>                     -> flip that checkout to PAYMENT_SUCCESS
    POST /__amount/<id>/<pesos>           -> make the provider report a smaller amount
    GET  /__requests                     -> every checkout body we were sent
"""
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CHECKOUTS = {}
LOG = []


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authed(self):
        return self.headers.get("Authorization", "").startswith("Basic ")

    def _public(self, c):
        return {k: v for k, v in c.items() if not k.startswith("_")}

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n).decode() if n else "{}"

        if self.path.startswith("/__pay/"):
            cid = self.path.rsplit("/", 1)[-1]
            if cid not in CHECKOUTS:
                return self._json(404, {"error": "no checkout"})
            c = CHECKOUTS[cid]
            c["status"] = "PAYMENT_SUCCESS"
            c["isPaid"] = True
            if c["_amount"] is not None:
                c["amount"] = c["_amount"]
            return self._json(200, self._public(c))

        m = re.fullmatch(r"/__amount/([^/]+)/([\d.]+)", self.path)
        if m:
            cid, amount = m.group(1), float(m.group(2))
            if cid not in CHECKOUTS:
                return self._json(404, {"error": "no checkout"})
            CHECKOUTS[cid]["_amount"] = amount
            return self._json(200, {"ok": True, "amount": amount})

        if self.path != "/checkout/v1/checkouts":
            return self._json(404, {"error": "not found"})
        if not self._authed():
            return self._json(401, {"error": "unauthorized"})
        body = json.loads(raw)
        LOG.append({"body": body, "auth": self.headers.get("Authorization")})
        cid = f"chk_{len(CHECKOUTS) + 1:04d}"
        total = body.get("totalAmount") or {}
        CHECKOUTS[cid] = {
            "id": cid,
            "status": "PENDING_PAYMENT",
            "isPaid": False,
            "amount": total.get("value"),
            "_amount": None,
            "currency": total.get("currency"),
            "requestReferenceNumber": body.get("requestReferenceNumber"),
            "fundSource": {"type": "card"},
        }
        return self._json(200, {"checkoutId": cid, "redirectUrl": f"https://checkout.maya.test/{cid}"})

    def do_GET(self):
        if self.path == "/__requests":
            return self._json(200, {"requests": LOG})
        m = re.fullmatch(r"/payments/v1/payments/([^/]+)", self.path)
        if m:
            if not self._authed():
                return self._json(401, {"error": "unauthorized"})
            c = CHECKOUTS.get(m.group(1))
            if not c:
                return self._json(404, {"error": "not found"})
            return self._json(200, self._public(c))
        return self._json(404, {"error": "not found"})


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "4040"))), H).serve_forever()
```

Verify by hand (no app needed):

```bash
cd "D:/hermes project/QUESTION BANK/_tools"
PORT=4040 python mock_maya.py &        # leave running
sleep 1
curl -s -X POST localhost:4040/checkout/v1/checkouts \
  -H "Authorization: Basic $(printf 'pk_test:' | base64)" \
  -H 'Content-Type: application/json' \
  -d '{"totalAmount":{"value":149,"currency":"PHP"},"requestReferenceNumber":"abc"}'
# expect: {"checkoutId": "chk_0001", "redirectUrl": "https://checkout.maya.test/chk_0001"}
curl -s localhost:4040/payments/v1/payments/chk_0001 -H "Authorization: Basic $(printf 'sk_test:' | base64)"
# expect: {"id":"chk_0001","status":"PENDING_PAYMENT","isPaid":false,"amount":149,...}
curl -s -X POST localhost:4040/__pay/chk_0001
# expect: {"status":"PAYMENT_SUCCESS","isPaid":true,...}
```

Commit the mock with the tools:
`git -C "D:/hermes project/QUESTION BANK" add _tools/mock_maya.py` is **not** a repo — just
leave the file on disk; it is a test fixture, not shipped code.

### T9 — End-to-end run against the real routes

Create `D:\hermes project\QUESTION BANK\_tools\maya_e2e.py`. It mints a throwaway student,
drives checkout + webhook + reconcile through the app pointed at the mock, and cleans up.

```python
"""End-to-end Maya checkout against mock_maya.py.

    mock:   PORT=4040 python mock_maya.py
    app:    cd "D:/hermes project/teacher ceppee"
            NEXT_DIST_DIR=.next-maya MAYA_PUBLIC_KEY=pk_test MAYA_SECRET_KEY=sk_test \
            MAYA_API_BASE=http://localhost:4040 NEXT_PUBLIC_SITE_URL=http://localhost:3030 \
            npx next dev -p 3030
    test:   python maya_e2e.py
"""
import base64
import json
import os
import time
import urllib.error
import urllib.request

APP = r"D:\hermes project\teacher ceppee"
BASE = os.environ.get("CEPPEE_BASE", "http://localhost:3030")
MOCK = os.environ.get("MOCK_BASE", "http://localhost:4040")

env = {}
for line in open(os.path.join(APP, ".env.local"), encoding="utf-8"):
    if "=" in line and not line.strip().startswith("#"):
        k, v = line.strip().split("=", 1)
        env[k] = v.strip()
URL = env["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/")
SRV = env["SUPABASE_SERVICE_ROLE_KEY"]
REF = URL.split("//")[1].split(".")[0]

stamp = int(time.time())
EMAIL, PW = f"maya-{stamp}@example.com", f"Maya!{stamp}Aa"
ok = True
uid = None


def check(label, got, want):
    global ok
    good = got == want
    ok = ok and good
    print(f"{'PASS' if good else 'FAIL'}  {label}  {got}")


def api(path, data=None, method=None, prefer=None):
    body = json.dumps(data).encode() if data is not None else None
    hdr = {"Content-Type": "application/json", "apikey": SRV, "Authorization": f"Bearer {SRV}"}
    if prefer:
        hdr["Prefer"] = prefer
    req = urllib.request.Request(URL + path, data=body, method=method or ("POST" if body else "GET"), headers=hdr)
    raw = urllib.request.urlopen(req, timeout=60).read().decode()
    return json.loads(raw) if raw.strip() else None


def app(path, data=None, cookie=None, headers=None, method=None):
    body = json.dumps(data).encode() if data is not None else None
    hdr = {"Content-Type": "application/json", **(headers or {})}
    if cookie:
        hdr["Cookie"] = cookie
    req = urllib.request.Request(BASE + path, data=body, method=method or ("POST" if body else "GET"), headers=hdr)
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def mock(path, data=None, method=None):
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(MOCK + path, data=body, method=method or ("POST" if body else "GET"),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def b64url(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def cookie_for(session):
    inner = {
        "access_token": session["access_token"],
        "token_type": session.get("token_type", "bearer"),
        "expires_in": session.get("expires_in", 3600),
        "expires_at": int(time.time()) + int(session.get("expires_in", 3600)),
        "refresh_token": session["refresh_token"],
        "user": session["user"],
    }
    return f"sb-{REF}-auth-token=base64-" + b64url(json.dumps(inner).encode())


# ---- throwaway student -----------------------------------------------------
user = api("/auth/v1/admin/users", {"email": EMAIL, "password": PW, "email_confirm": True})
uid = user["id"]
session = api("/auth/v1/token?grant_type=password", {"email": EMAIL, "password": PW})
COOKIE = cookie_for(session)
print("student", uid)

# 1. checkout creates a Maya session in PESOS and records the right provider
status, body = app("/api/paymongo/checkout", {"track": "LET", "plan": "monthly", "level": "elementary"}, COOKIE)
check("checkout http", status, 200)
j = json.loads(body)
check("checkout url is the mock", j["url"].startswith("https://checkout.maya.test/"), True)
pid = j["id"]
row = api(f"/rest/v1/payments?id=eq.{pid}&select=provider,status,amount,checkout_id", prefer="return=representation")[0]
check("provider row", row["provider"], "maya")
check("amount is centavos", row["amount"], 14900)
check("status pending", row["status"], "pending")
check("checkout_id stored", row["checkout_id"].startswith("chk_"), True)
sent = mock("/__requests")["requests"][-1]["body"]
check("maya got pesos, not centavos", sent["totalAmount"]["value"], 149)
check("maya got our reference", sent["requestReferenceNumber"], pid)

# 2. a foreign / unknown reference is acknowledged, never a 5xx
status, body = app("/api/paymongo/webhook", {"id": "00000000-0000-4000-8000-000000000000",
                                            "paymentStatus": "PAYMENT_SUCCESS", "amount": 149},
                   headers={"x-maya-webhook-signature": "nonce=x,v1=y", "x-maya-webhook-timestamp": str(int(time.time() * 1000))})
check("unknown id http", status, 200)
check("unknown id body", json.loads(body).get("ignored"), "unknown payment")

# 3. a non-success status changes nothing
status, body = app("/api/paymongo/webhook", {"id": row["checkout_id"], "paymentStatus": "PAYMENT_FAILED", "amount": 149},
                   headers={"x-maya-webhook-signature": "nonce=x,v1=y", "x-maya-webhook-timestamp": str(int(time.time() * 1000))})
check("failed event ignored", json.loads(body).get("ignored"), "PAYMENT_FAILED")
check("still pending", api(f"/rest/v1/payments?id=eq.{pid}&select=status")[0]["status"], "pending")

# 4. the real thing: mock says paid, webhook activates
mock(f"/__pay/{row['checkout_id']}")
status, body = app("/api/paymongo/webhook", {"id": row["checkout_id"], "paymentStatus": "PAYMENT_SUCCESS",
                                            "amount": 149, "fundSource": {"type": "card"}},
                   headers={"x-maya-webhook-signature": "nonce=x,v1=y", "x-maya-webhook-timestamp": str(int(time.time() * 1000))})
check("paid webhook http", status, 200)
check("activated", json.loads(body).get("activated"), True)
check("row paid", api(f"/rest/v1/payments?id=eq.{pid}&select=status")[0]["status"], "paid")
subs = api(f"/rest/v1/subscriptions?user_id=eq.{uid}&select=track,scope,level,status")
check("one subscription", len(subs), 1)
check("scope", subs[0]["scope"], "level")
check("level", subs[0]["level"], "elementary")

# 5. replay is inert
before = len(api(f"/rest/v1/subscriptions?user_id=eq.{uid}&select=id"))
status, body = app("/api/paymongo/webhook", {"id": row["checkout_id"], "paymentStatus": "PAYMENT_SUCCESS", "amount": 149},
                   headers={"x-maya-webhook-signature": "nonce=x,v1=y", "x-maya-webhook-timestamp": str(int(time.time() * 1000))})
check("replay http", status, 200)
check("no second subscription", len(api(f"/rest/v1/subscriptions?user_id=eq.{uid}&select=id")), before)

# 6. underpayment is refused (second order)
status, body = app("/api/paymongo/checkout", {"track": "LET", "plan": "bsed"}, COOKIE)
pid2 = json.loads(body)["id"]
cid2 = api(f"/rest/v1/payments?id=eq.{pid2}&select=checkout_id")[0]["checkout_id"]
mock(f"/__amount/{cid2}/100")
mock(f"/__pay/{cid2}")
status, body = app("/api/paymongo/webhook", {"id": cid2, "paymentStatus": "PAYMENT_SUCCESS", "amount": 100},
                   headers={"x-maya-webhook-signature": "nonce=x,v1=y", "x-maya-webhook-timestamp": str(int(time.time() * 1000))})
check("underpay http", status, 400)
check("underpay not paid", api(f"/rest/v1/payments?id=eq.{pid2}&select=status")[0]["status"], "pending")

# 7. reconcile recovers a paid order whose webhook never arrived
status, body = app("/api/paymongo/checkout", {"track": "LET", "plan": "beed"}, COOKIE)
pid3 = json.loads(body)["id"]
cid3 = api(f"/rest/v1/payments?id=eq.{pid3}&select=checkout_id")[0]["checkout_id"]
mock(f"/__pay/{cid3}")
api(f"/rest/v1/payments?id=eq.{pid3}", {"created_at": "2026-01-01T00:00:00Z"}, method="PATCH",
    prefer="return=representation")  # older than the 10-minute cutoff
out = api("/rest/v1/rpc/activate_payment", None)  # no-op guard; cron path below
status, body = app("/api/paymongo/reconcile", {}, headers={"x-cron-secret": env.get("CRON_SECRET", "test-cron")}, method="POST")
check("reconcile http", status, 200)
check("reconcile activated", any(r["outcome"] == "activated" for r in json.loads(body)["results"]), True)

# ---- cleanup ---------------------------------------------------------------
api(f"/auth/v1/admin/users/{uid}", method="DELETE")
api(f"/rest/v1/payments?user_id=eq.{uid}", method="DELETE")
print("OK" if ok else "FAILURES")
raise SystemExit(0 if ok else 1)
```

Before running: `CRON_SECRET` must be set in `.env.local` (it is, for the daily cron). If it is
not, start the app with `CRON_SECRET=test-cron`.

Run:

```bash
cd "D:/hermes project/QUESTION BANK/_tools" && PORT=4040 python mock_maya.py &
cd "D:/hermes project/teacher ceppee" && NEXT_DIST_DIR=.next-maya \
  MAYA_PUBLIC_KEY=pk_test MAYA_SECRET_KEY=sk_test MAYA_API_BASE=http://localhost:4040 \
  NEXT_PUBLIC_SITE_URL=http://localhost:3030 npx next dev -p 3030 &
sleep 20
cd "D:/hermes project/QUESTION BANK/_tools" && python maya_e2e.py
# expect 20+ PASS lines, then "OK", exit 0
```

If Maya's checkout call is rejected with 502, read the `detail` field in the response body (the
route echoes provider errors to admins) and compare against mock_maya.py's expected auth —
`MAYA_PUBLIC_KEY` must be present **and** the mock must see a `Basic` header.

After the run: `git checkout -- tsconfig.json` (next dev rewrites it), and stop the two
background processes.

Commit: `git commit -am "test(payments): end-to-end Maya checkout against a local mock"`

### T10 — Optional hardening: verify Maya's RSA signature

Only do this **after** one real production webhook payload exists (capture it via Vercel logs).
Default stays off (`MAYA_VERIFY_SIGNATURE` unset) because the flatten/sort/join algorithm is
easy to get wrong and a wrong verifier rejects every genuine payment, which looks exactly like
"students pay and nothing unlocks".

When the payload is captured:
1. Save two public keys in Vercel: `MAYA_WEBHOOK_PUBKEY_1`, `MAYA_WEBHOOK_PUBKEY_2` (from
   `developers.maya.ph/reference/webhook-security`; both are needed for their key rotation).
2. Add a `verifyMayaSignature(raw, header)` to `src/lib/maya.ts` that parses
   `nonce=…,v1=…`, flattens the JSON to sorted `k=v` strings, joins with `&`, appends
   `&nonce=<nonce>`, and verifies `v1` (hex) with `crypto.createVerify("RSA-SHA256")` against
   key 1 then key 2.
3. In `handleMaya`, return 401 when it fails **and** `MAYA_VERIFY_SIGNATURE === "1"`.
4. TDD: extend `tests/maya-provider.test.mjs` with a test that signs a fixture with a locally
   generated RSA key pair and asserts both the pass and the tampered-body 401 path.

Do not ship this on a guess. The server-side payment re-read in T5 already makes forgery inert.

### T11 — Enable it (owner steps, in this order)

These are the human gates; nothing here is code and nothing here should be hurried.

1. **HitPay question (today, 15 minutes).** Email HitPay support: *"I am a DTI-registered sole
   proprietor (DTI certificate + BIR 2303). I do not yet have a corporate bank account. Will a
   bank certificate or statement in my own name, matching the DTI-registered business name,
   satisfy the 'business bank proof' requirement?"* If yes, this whole plan is insurance rather
   than a migration.
2. **Maya Business Manager** — `https://pbm.paymaya.com`, register as **Sole Proprietor**,
   upload DTI certificate, BIR 2303, one valid ID, and the live site
   `https://www.teacherceppee.com`. Select **Maya Checkout** as the solution.
3. **Maya Business Deposit** — in Business Manager, accept the activation banner and submit the
   Deposit requirements (business details, ID, selfie, T&Cs). This is the settlement account
   and the answer to the bank-account problem. Expect up to 3 business days.
4. **API keys** — Solutions → Maya Checkout → *Set up Online Payments* (website name, platform
   "custom site"). **Copy both keys immediately**; they are shown once. Paste them yourself into
   Vercel → Settings → Environment Variables, **Production scope**:
   `MAYA_PUBLIC_KEY`, `MAYA_SECRET_KEY`, and leave `MAYA_API_BASE` unset (production base is the
   default). Redeploy — env changes are inert until then.
5. **Webhook** — Business Manager → Settings → Webhooks → merchant account → URL
   `https://www.teacherceppee.com/api/paymongo/webhook`, topics `PAYMENT_SUCCESS`,
   `PAYMENT_FAILED`, `PAYMENT_EXPIRED`, `PAYMENT_CANCELLED`. (Leave the legacy `CHECKOUT_*`
   topics alone — this app ignores them.)
6. **Pilot** — after Maya's go-live checklist, buy the ₱149 monthly pass yourself with a real
   GCash/QR Ph payment, confirm `/payment/success` turns green, Admin → Payments shows `maya`,
   the dashboard shows the pass, and the elementary hub unlocks. Then refund it in the Maya
   dashboard. Report the exact MDR Maya charged on that transaction — that is the only figure
   that matters.
7. **Rollback is one env var**: delete `MAYA_SECRET_KEY` (or `MAYA_PUBLIC_KEY`) in Vercel and
   redeploy — `activeProvider()` falls back to HitPay with zero code changes. `PAYMENTS_PAUSED=1`
   pauses selling entirely without touching code.

### T12 — Update the skill

After T11, patch `skill:teacher-ceppee` (`Payments plumbing` section) with: Maya's four seams,
the pesos-vs-centavos boundary, the "re-fetch before activating" rule, the 4-retry webhook
budget, the 1.0% vs 1.6% QR Ph ambiguity, and the fact that Maya Business Deposit is the
settlement path. Also record in `references/payments-ph.md` the onboarding table row for Maya.

---

## 5. Tests / validation summary

| Layer | Command | Expected |
|---|---|---|
| Contract test, red | `node --test tests/maya-provider.test.mjs` (before T2) | `# fail 6` |
| Type check | `npx tsc -p tsconfig.json --noEmit` | no output, exit 0 |
| Contract test, green | `node --test tests/maya-provider.test.mjs` (after T7) | `# pass 6`, exit 0 |
| No regressions | `node --test tests/*.test.mjs` | all pass, 0 failures |
| Mock sanity | `curl` calls in T8 | `chk_0001`, `PENDING_PAYMENT` → `PAYMENT_SUCCESS` |
| End-to-end | `python maya_e2e.py` (T9) | ~20 PASS, `OK`, exit 0 |
| Live pilot | one real ₱149 purchase (T11.6) | success page green, row `paid`/`maya`, pass active |

Assertions that must exist (each maps to a bug seen before in this repo):
- the provider received **pesos** (`149`), not centavos (`14900`);
- `requestReferenceNumber` equals `payments.id`;
- a foreign/unknown `id` is a **200** with `ignored`, never a 500 retry storm;
- an underpayment is **400** and activates nothing;
- a replay leaves `subscriptions` untouched;
- reconcile recovers an order whose webhook never arrived;
- `provider` on the row equals the gateway that created it (this is the reconciler's key).

---

## 6. Risks, tradeoffs, open questions

Risks
- **Approval is the critical path, not code.** Maya's RM-driven go-live can take longer than
  HitPay's same-day review. Do not announce a sale date until the pilot clears.
- **QR Ph rate is ambiguous (1.0% pricing page vs 1.6% online page).** Plan on 1.6%; if the
  term sheet says 1.0%, the plan gets better, not worse.
- **VAT treatment of the MDR is unclear.** If the quoted rate excludes 12% VAT, ₱1.60 becomes
  ₱1.79. Ask in writing; compute the real take on the first settlement report.
- **Webhook signature not enforced in code by default** — deliberate. The server-side re-read is
  the control; the RSA verifier is T10, behind a flag, after a captured payload.
- **Single-vendor concentration.** Gateway + wallet + deposit account all become Maya. Keep
  HitPay wired (it already is) and keep the reconcile cron working for both.
- **`checkout_id` is unique per row**; if Maya ever reuses a checkout id after expiry (it does
  not per docs), the insert of the *new* row would be the one to fail — the index is on our
  column, and we write a fresh row per attempt, so this is only a theoretical concern. Watch for
  it if a retry after expiry errors.
- **Peso float formatting**: `plan.price` is an integer; if a plan ever gets a decimal price,
  `totalAmount.value` must be rounded to 2 decimals or Maya rejects the request.

Tradeoffs
- One more adapter (~200 lines) for a gateway that may not be needed if HitPay accepts the
  owner's personal bank certificate. Accepted: it is a day's work against losing the only
  working payment path when HitPay pulls the plug.
- Keeping three older adapters means four code paths where one would do. Accepted: every
  removal so far has been re-added within a month because onboarding status keeps changing.

Open questions for Maya (ask the RM in one email)
1. Can a DTI sole proprietor settle to an **existing** personal/business bank account, or is
   Maya Business Deposit mandatory?
2. Is the online QR Ph MDR **1.0% or 1.6%**, and is that VAT-inclusive?
3. What is the **settlement schedule** per method (QR Ph / GCash / cards), and is instant payout
   available?
4. Is **GCash** a native method on Checkout at 2%, or only reachable via QR Ph?
5. Is there an onboarding or monthly fee for Checkout that the public rate card does not list?
6. Can webhook signature verification be enabled per-endpoint, and will they send one real
   sample payload to a staging URL?

Open questions for the owner
1. Do you want Maya to become primary the moment its keys are in, or only after the first real
   pilot purchase? (Plan assumes: keys in = switch, rollback = delete a key.)
2. Are you willing to open Maya Business Deposit (money held at Maya Bank) as the settlement
   account, or do you want to wait for the traditional-bank answer from HitPay?
