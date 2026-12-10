// tests/plans-scope.test.mjs — pins the Dec 2026 entitlement rules.
//
// Two changes the owner settled on:
//   1. CSE is sold as ONE product (₱400, whole track). The ₱230 per-category
//      pass is gone for CSE; LET keeps it.
//   2. A ₱230 pass buys exactly ONE paper (a subject, or one majorship) and
//      that is the only paper it opens in Mocks, Flashcards and Subject Drills.
//
// Source-level assertions: the rules live in TS constants, JSX conditions and
// one SQL function, and rendered-HTML matching is brittle here.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

test("PLANS: the subject pass is LET only, and CSE sells one plan", () => {
  const src = read("src/lib/paymongo.ts");
  assert.match(src, /id: "subject"[\s\S]{0,400}tracks: \["LET"\]/, "subject pass must not list CSE");
  assert.ok(!/id: "subject"[\s\S]{0,400}tracks: \["CSE", "LET"\]/.test(src), "old CSE category plan must stay gone");
  assert.match(src, /track === "CSE" \? \["csec"\] : \["beed", "bsed", "subject"\]/);
});

test("pricing: the per-paper section renders for LET only", () => {
  const src = read("src/app/(site)/pricing/page.tsx");
  assert.match(src, /\{track === "LET" && coreSubjects\.length > 0 && \(/);
  assert.ok(!src.includes('Or just one {track === "CSE" ? "category" : "paper"}'), "CSE category cards must stay gone");
  assert.match(src, /categories are not sold separately/);
});

test("mock pages gate on the paper, not the track", () => {
  const exam = read("src/app/(site)/exam/[examId]/page.tsx");
  const set = read("src/app/(site)/exam/set/[setId]/page.tsx");
  const hub = read("src/components/study/TrackGameHub.tsx");
  assert.match(exam, /canAccessExam\(subs, e\)/);
  assert.match(set, /canAccess\(subs, \{[\s\S]{0,120}subject: s\.subject/);
  const uses = hub.match(/canAccessExam\(subs, e\)/g) ?? [];
  assert.ok(uses.length >= 3, `every mock card must use canAccessExam (found ${uses.length})`);
  assert.ok(!/canAccess\(subs, \{ track: trackKey, level: e\.level \}\)/.test(hub), "the coarse level-only gate must stay gone");
});

test("hub: campaign lock follows the active paper", () => {
  const hub = read("src/components/study/TrackGameHub.tsx");
  assert.match(hub, /const campaignUnlocked = useMemo/);
  assert.match(hub, /subscribed: campaignUnlocked/);
});

test("access.ts: a mock needs every paper it draws from", () => {
  const src = read("src/lib/access.ts");
  assert.match(src, /export function canAccessExam/);
  assert.match(src, /papers\.every\(/);
});

test("SQL: start_set_mock filters each draw through user_can_access", () => {
  const sql = read("supabase/paper-mocks.sql");
  const preds = sql.match(/public\.user_can_access\(q\.track, q\.level, q\.subject, q\.specialization\)/g) ?? [];
  assert.equal(preds.length, 3, "own items + both top-up draws must be scoped");
  assert.match(sql, /create function public\.start_set_mock/);
});

test("SQL: one blueprint mock per majorship, keyed by specialization", () => {
  const sql = read("supabase/paper-mocks.sql");
  const rows = sql.match(/array\['Specialization'\], 150, 75, \d+, true\)/g) ?? [];
  assert.equal(rows.length, 11, "9 secondary majors + 2 elementary papers");
});
