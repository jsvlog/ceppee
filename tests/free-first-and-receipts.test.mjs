// tests/free-first-and-receipts.test.mjs — pins the Dec 2026 pair.
//
//   1. Set 1 of every paper is a free preview (no pass), on both tracks.
//   2. A manual payment's receipt is fingerprinted so the admin can see two
//      accounts filing the SAME picture — the reference number is optional and
//      cannot be relied on.
//
// Source-level assertions: the rules live in SQL, a pure helper and JSX, and
// the rendered pages are behind auth.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

test("SQL: start_set_mock frees set 1 in the gate and in every draw", () => {
  const sql = read("supabase/free-first-set.sql");
  const hits = sql.match(/set_no = 1/g) ?? [];
  // One mention in the header + the gate + the three draws.
  assert.equal(hits.length, 5, "gate + three draws (+1 in the comment)");
  assert.match(sql, /v_sets\.set_no = 1 or public\.bank_access\(v_sets\.track\)/);
  assert.match(sql, /\(public\.user_can_access\(q\.track, q\.level, q\.subject, q\.specialization\) or v_sets\.set_no = 1\)/);
});

test("campaign map: set 1 is playable without a pass, set 2+ stays locked", () => {
  const game = read("src/lib/game.ts");
  assert.match(game, /const freePreview = s\.set_no === 1;/);
  assert.match(game, /if \(!opts\.subscribed && !freePreview\) return \{ set: s, state: "locked"/);
});

test("set page: set 1 opens, later sets explain the free preview", () => {
  const page = read("src/app/(site)/exam/set/[setId]/page.tsx");
  assert.match(page, /const freeFirst = !hasPass && s\.set_no === 1;/);
  assert.match(page, /if \(!hasPass && !freeFirst\)/);
  assert.match(page, /Set 1 of this paper is free/);
});

test("hub: the free node says so", () => {
  const hub = read("src/components/study/TrackGameHub.tsx");
  assert.match(hub, /freePreview=\{!campaignUnlocked && node\.set\.set_no === 1\}/);
  assert.match(hub, /🎁 Play free →/);
});

test("receipts: fingerprints are taken in the browser and stored on the order", () => {
  const lib = read("src/lib/receipt.ts");
  assert.match(lib, /export async function fingerprintFile/);
  assert.match(lib, /export function hammingHex/);
  assert.match(lib, /export function groupReceiptDuplicates/);
  assert.match(lib, /canvas\.width = 9/);
  const route = read("src/app/api/payment-request/route.ts");
  assert.match(route, /proof_sha256: proofSha/);
  assert.match(route, /proof_phash: proofPhash/);
  const modal = read("src/components/ManualPayModal.tsx");
  assert.match(modal, /proof_phash: fp\.phash/);
  // The reference number must stay optional — it is friction at checkout.
  assert.match(modal, /Reference number <span[^>]*>\(optional\)<\/span>/);
});

test("admin: a Receipts tab groups the same picture filed by several accounts", () => {
  const admin = read("src/app/(site)/admin/AdminClient.tsx");
  assert.match(admin, /\{ id: "receipts", label: "🧾 Receipts" \}/);
  assert.match(admin, /function ReceiptsTab/);
  assert.match(admin, /groupReceiptDuplicates\(receiptRows, 8\)/);
  assert.match(admin, /same receipt · \{g\.rows\.length\} orders/);
  // Older orders can be fingerprinted from the panel.
  assert.match(admin, /postAdmin\("scan_receipt"/);
  const api = read("src/app/api/admin/route.ts");
  assert.match(api, /case "scan_receipt"/);
});

test("receipt columns exist in the migration", () => {
  const sql = read("supabase/receipt-dedupe.sql");
  for (const col of ["proof_sha256", "proof_phash", "proof_scanned_at"]) {
    assert.ok(sql.includes(col), `${col} missing`);
  }
});
