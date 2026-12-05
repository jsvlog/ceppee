import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getUserContext, hasActiveSub } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Reading Materials",
  description:
    "Review notes for the Civil Service Exam and the LET — General Information, Verbal, Numerical, Analytical, Clerical, Gen Ed, Prof Ed and every majorship — written to be read, not skimmed.",
};

type ShelfBook = {
  id: string;
  title: string;
  slug: string;
  track: "CSE" | "LET";
  subject: string;
  specialization: string | null;
  level: string;
  volume: number;
  word_count: number;
  section_count: number;
  part_count: number;
  description: string | null;
  readable: number;
  completed: number;
};

const GROUPS: { key: string; track: "CSE" | "LET"; label: string; blurb: string; match: (b: ShelfBook) => boolean }[] = [
  {
    key: "gen",
    track: "LET",
    label: "General Education",
    blurb: "The 10 Gen Ed areas: communication, Filipino, history, Rizal, science, math and more.",
    match: (b) => b.track === "LET" && b.subject === "General Education",
  },
  {
    key: "prof",
    track: "LET",
    label: "Professional Education",
    blurb: "The teaching side of the exam: foundations, assessment, curriculum, classroom management.",
    match: (b) => b.track === "LET" && b.subject === "Professional Education",
  },
  {
    key: "major",
    track: "LET",
    label: "Majorship",
    blurb: "Your specialization paper — pick the one you filed for.",
    match: (b) => b.track === "LET" && b.specialization !== null,
  },
  {
    key: "cse-gi",
    track: "CSE",
    label: "General Information",
    blurb: "1987 Constitution, RA 6713, peace and human rights, environment and current events.",
    match: (b) => b.track === "CSE" && b.subject === "General Information",
  },
  {
    key: "cse-verbal",
    track: "CSE",
    label: "Verbal Ability",
    blurb: "English and Filipino: vocabulary, grammar, paragraph and reading comprehension.",
    match: (b) => b.track === "CSE" && b.subject === "Verbal Ability",
  },
  {
    key: "cse-num",
    track: "CSE",
    label: "Numerical Ability",
    blurb: "Arithmetic, fractions, percentages, ratios, data interpretation — no calculator.",
    match: (b) => b.track === "CSE" && b.subject === "Numerical Ability",
  },
  {
    key: "cse-ana",
    track: "CSE",
    label: "Analytical Ability",
    blurb: "Word analogy, logic, assumptions and conclusions, data interpretation. Professional paper.",
    match: (b) => b.track === "CSE" && b.subject === "Analytical Ability",
  },
  {
    key: "cse-cler",
    track: "CSE",
    label: "Clerical Ability",
    blurb: "Filing, coding and spelling — the section that decides most Sub-Professional results.",
    match: (b) => b.track === "CSE" && b.subject === "Clerical Ability",
  },
];

function bookMeta(b: ShelfBook) {
  const hours = Math.max(1, Math.round(b.word_count / 250 / 60));
  return `${b.section_count} sections · ${hours} hours of reading`;
}

export default async function ReadShelf() {
  const supabase = await createClient();
  const { user, subs, isAdmin } = await getUserContext();
  const subscribed = isAdmin || hasActiveSub(subs, "LET") || hasActiveSub(subs, "CSE");

  const { data } = await supabase.rpc("reading_shelf");
  // `track` arrives with supabase/cse-bank.sql; older rows/DBs fall back to the
  // slug prefix so the shelf never goes blank mid-migration.
  const books = ((data ?? []) as ShelfBook[]).map((b) => ({
    ...b,
    track: b.track ?? (b.slug.startsWith("cse-") ? "CSE" : "LET"),
  }));
  const totalSections = books.reduce((n, b) => n + b.section_count, 0);
  const totalWords = books.reduce((n, b) => n + b.word_count, 0);

  const started = books.filter((b) => b.completed > 0);
  const overall = totalSections ? Math.round((started.reduce((n, b) => n + b.completed, 0) / totalSections) * 100) : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-10 max-w-2xl">
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[#b45309]">Read</p>
        <h1 className="text-4xl font-black text-[#16331f] sm:text-5xl">Reading materials</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37] bg-[#fef9c3] px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-[#92400e]">
            🍎 LET · Licensure Exam for Teachers
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16a34a] bg-[#dcfce7] px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-[#15803d]">
            🏛️ CSE · Civil Service Exam
          </span>
          <span className="text-[11px] font-semibold text-[#8aa08f]">
            Each exam&apos;s pass unlocks its own books.
          </span>
        </div>
        <p className="mt-3 text-[15px] leading-relaxed text-[#4a6553]">
          The long version of every subject: {totalSections.toLocaleString()} sections,
          {" "}{Math.round(totalWords / 1000).toLocaleString()}k words of review notes — about{" "}
          {Math.round(totalWords / 250 / 60)} hours of reading if you go cover to cover.
          Each section is a 5–12 minute read, so you can pick it up between practice sets.
        </p>
      </div>

      {user && subscribed && overall > 0 && (
        <div className="card mb-8 p-5">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-bold text-[#16331f]">Your reading progress</span>
            <span className="text-[#5c7863]">{overall}% of the library</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#e7efe1]">
            <div className="h-full rounded-full bg-gradient-to-r from-[#15803d] to-[#d4af37]" style={{ width: `${overall}%` }} />
          </div>
        </div>
      )}

      {!user && (
        <div className="card mb-8 flex flex-col gap-3 border-[#f3e3b8] bg-[#fffdf4] p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-[#6b5a20]">
            <strong className="font-bold">First section of every book is free.</strong> Log in to keep
            your place; a CSE or LET pass unlocks that exam&apos;s books.
          </p>
          <Link href="/login?next=/read" className="btn-primary whitespace-nowrap px-5 py-2.5 text-sm">
            Log in
          </Link>
        </div>
      )}

      {!user && books.length === 0 && (
        <p className="text-sm text-[#5c7863]">The library is being loaded — check back in a moment.</p>
      )}

      {GROUPS.map((g, gi) => {
        const list = books.filter(g.match);
        if (!list.length) return null;
        const firstOfTrack = gi === 0 || GROUPS[gi - 1].track !== g.track;
        return (
          <div key={g.key}>
          {firstOfTrack && (
            <h2 className="mb-4 mt-2 text-xs font-black uppercase tracking-widest text-[#94a896]">
              {g.track === "CSE" ? "🏛️ Civil Service Exam" : "🍎 Licensure Exam for Teachers"}
            </h2>
          )}
          <section className="mb-12">
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="text-xl font-black text-[#16331f]">{g.label}</h2>
              <span className="text-xs font-semibold uppercase tracking-wide text-[#8aa08f]">
                {list.length} {list.length === 1 ? "book" : "books"}
              </span>
            </div>
            <p className="mb-5 max-w-2xl text-sm text-[#5c7863]">{g.blurb}</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((b) => {
                const pct = b.section_count ? Math.round((b.completed / b.section_count) * 100) : 0;
                const locked = b.readable < b.section_count;
                return (
                  <Link
                    key={b.id}
                    href={`/read/${b.slug}`}
                    className="card card-hover group flex flex-col p-5"
                  >
                    <div className="mb-2 flex items-start justify-between gap-3">
                      <h3 className="text-[15px] font-bold leading-snug text-[#16331f] group-hover:text-[#15803d]">
                        {b.title}
                      </h3>
                      {locked ? (
                        <span className="shrink-0 rounded-full bg-[#f1f7ec] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#4a6553]">
                          Free sample
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-[#dcfce7] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#166534]">
                          Unlocked
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#8aa08f]">{bookMeta(b)}</p>
                    {b.completed > 0 && (
                      <div className="mt-4">
                        <div className="mb-1 flex justify-between text-[11px] font-semibold text-[#5c7863]">
                          <span>{b.completed} read</span>
                          <span>{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e7efe1]">
                          <div className="h-full rounded-full bg-[#15803d]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    )}
                    <span className="mt-auto pt-4 text-xs font-bold text-[#15803d]">Open →</span>
                  </Link>
                );
              })}
            </div>
          </section>
          </div>
        );
      })}
    </div>
  );
}
