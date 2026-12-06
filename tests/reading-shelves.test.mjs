import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

test("each exam has its own reading shelf, and neither one renders the other's books", () => {
  const letPage = read("src/app/(site)/read/page.tsx");
  const csePage = read("src/app/(site)/read/cse/page.tsx");

  assert.match(letPage, /<ReadingLibrary track="LET" \/>/);
  assert.match(csePage, /<ReadingLibrary track="CSE" \/>/);

  const lib = read("src/components/ReadingLibrary.tsx");
  // the shelf is filtered to the exam it was asked for
  assert.match(lib, /const books = all\.filter\(\(b\) => b\.track === track\)/);

  const reading = read("src/lib/reading.ts");
  assert.match(reading, /LET: "\/read", CSE: "\/read\/cse"/);
});

test("a reading section is unlocked by the pass of the exam the book belongs to", () => {
  const book = read("src/app/(site)/read/[book]/page.tsx");
  const reader = read("src/app/(site)/read/[book]/[order]/page.tsx");

  // A CSE pass must open CSE books; the old hard-coded LET check locked them out.
  assert.ok(!book.includes('hasActiveSub(subs, "LET")'), "book page must not hard-code the LET pass");
  assert.ok(!reader.includes('hasActiveSub(subs, "LET")'), "reader must not hard-code the LET pass");
  assert.match(book, /hasActiveSub\(subs, track\)/);
  assert.match(reader, /hasActiveSub\(subs, track\)/);

  // and the way back points at the shelf of that same exam
  assert.match(book, /href=\{shelfHref\(track\)\}/);
});
