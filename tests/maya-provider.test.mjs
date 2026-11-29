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
