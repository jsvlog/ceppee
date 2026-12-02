// tests/manual-payment.test.mjs — the manual (GCash / bank + receipt) flow.
//
// Source-level on purpose: the behaviour itself is proven end-to-end by
// QUESTION BANK/_tools/manual_pay_e2e.py (API + activation) and by driving the
// real modal in a browser. These assertions are the cheap tripwire for the two
// ways this flow rots: a button that quietly points back at the retired gateway
// checkout, and an approval that stops going through activate_payment().
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

test("pricing buttons open the manual modal, not a gateway checkout", () => {
  const src = read("src/components/PlanCheckout.tsx");
  assert.match(src, /import ManualPayModal from "@\/components\/ManualPayModal"/);
  assert.match(src, /setOpen\(plan\)/);
  assert.ok(!src.includes("/api/paymongo/checkout"), "no hosted-checkout call from pricing");
  assert.match(src, /Get this pass — ₱/);
});

test("a majorship card keeps its own React key", () => {
  // every majorship is plan "subject" + subject "Specialization"; without the
  // major suffix React collapses them onto one key and drops all but the first.
  const src = read("src/components/PlanCheckout.tsx");
  assert.match(src, /const key = p\.id \+ \(p\.subject \?\? ""\) \+ \(p\.major \?\? ""\)/);
});

test("the receipt goes to the private bucket, under the student's own folder", () => {
  const src = read("src/components/ManualPayModal.tsx");
  assert.match(src, /from\("payment-proofs"\)/);
  assert.match(src, /const path = `\$\{user\.id\}\/\$\{crypto\.randomUUID\(\)\}/);
  assert.match(src, /fetch\("\/api\/payment-request"/);
});

test("the submit route never trusts a client amount and stamps provider=manual", () => {
  const src = read("src/app/api/payment-request/route.ts");
  assert.match(src, /resolveOrder\(admin, body\)/);
  assert.match(src, /amount: order\.plan\.amount/);
  assert.match(src, /provider: "manual"/);
  assert.match(src, /startsWith\(`\$\{user\.id\}\/`\)/, "proof must live under the caller's folder");
});

test("approval reuses activate_payment(), so scopes and stacking match the card flow", () => {
  const src = read("src/app/api/admin/route.ts");
  assert.match(src, /case "approve_manual_payment"/);
  assert.match(src, /admin\.rpc\("activate_payment"/);
  assert.match(src, /case "reject_manual_payment"/);
  assert.match(src, /status: "cancelled"/);
});

test("the admin queue renders the receipt through a signed URL", () => {
  const page = read("src/app/(site)/admin/page.tsx");
  assert.match(page, /createSignedUrls/);
  const client = read("src/app/(site)/admin/AdminClient.tsx");
  assert.match(client, /Manual payments — waiting for review/);
  assert.match(client, /Approve & unlock/);
});

test("the student sees the pending payment without hunting for it", () => {
  const dash = read("src/app/(site)/dashboard/DashboardClient.tsx");
  assert.match(dash, /payment is with us/);
  assert.match(dash, /Under review/);
  assert.match(dash, /Reason: \{p\.failure_note\}/);
  const pricing = read("src/app/(site)/pricing/page.tsx");
  assert.match(pricing, /You already sent a payment/);
});

test("an admin can change a decision after clicking the wrong button", () => {
  const api = read("src/app/api/admin/route.ts");
  assert.match(api, /case "undo_manual_payment"/);
  assert.match(api, /status: "pending",\s*\n\s*granted_expires_at: null/);
  const ui = read("src/app/(site)/admin/AdminClient.tsx");
  assert.match(ui, /Approve instead/);
  assert.match(ui, /Undo approval/);
  assert.ok(!ui.includes("Card &amp; e-wallet orders"), "the gateway list is gone from the admin tab");
});

test("GCash and bank settings are the same two fields, with a QR upload for each", () => {
  const src = read("src/app/(site)/admin/AdminClient.tsx");
  // both blocks offer Account name + Account number
  assert.match(src, /label="Account name"[\s\S]{0,400}label="Account number"[\s\S]{0,600}settingKey="pay_qr_gcash"/);
  assert.match(src, /label="Bank name"[\s\S]{0,400}label="Account name"[\s\S]{0,400}label="Account number"[\s\S]{0,600}settingKey="pay_qr_bank"/);
  // the QR is a real upload into the public bucket, not a URL box
  assert.match(src, /from\("payment-qr"\)\s*\n?\s*\.upload/);
  assert.match(src, /getPublicUrl/);
  assert.ok(!src.includes("pay_qr_url"), "the old paste-a-URL field is gone");
});

test("the payment window shows both QRs and lets the student copy either value", () => {
  const modal = read("src/components/ManualPayModal.tsx");
  assert.match(modal, /instructions\.qrGcashUrl/);
  assert.match(modal, /instructions\.qrBankUrl/);
  assert.match(modal, /alt="GCash QR code"/);
  assert.match(modal, /alt="Bank QR code"/);
  assert.match(modal, /<CopyPill value=\{instructions\.gcashName\}/);
  assert.match(modal, /<CopyPill value=\{instructions\.bankAccountName\}/);
});

test("no page still promises a PayMongo checkout", () => {
  const pricing = read("src/app/(site)/pricing/page.tsx");
  const home = read("src/app/(site)/page.tsx");
  for (const src of [pricing, home]) {
    assert.ok(!src.includes("PayMongo"), "gateway copy must be gone");
  }
  assert.match(pricing, /Pay by GCash, Maya or bank transfer|We take GCash, Maya and bank transfer/);
});
