import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getUserContext, hasActiveSub } from "@/lib/queries";
import { shelfHref } from "@/lib/reading";
import type { Track } from "@/lib/types";

type ShelfBook = {
  id: string;
  title: string;
  slug: string;
  track: Track;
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

type Group = {
  key: string;
  label: string;
  blurb: string;
  match: (b: ShelfBook) => boolean;
};

const EXAMS: Record<
  Track,
  {
    emoji: string;
    code: Track;
    full: string;
    heading: string;
    blurb: string;
    eyebrow: string;
  }
> = {
  LET: {
    emoji: "🍎",
    code: "LET",
    full: "Licensure Exam for Teachers",
    heading: "LET reading materials",
    blurb:
      "General Education, Professional Education and every majorship — the long version of each subject, written to be read, not skimmed.",
    eyebrow: "text-[#b45309]",
  },
  CSE: {
    emoji: "🏛️",
    code: "CSE",
    full: "Civil Service Exam",
    heading: "CSE reading materials",
    blurb:
      "General Information, Verbal, Numerical, Analytical and Clerical — the Civil Service notes, on their own shelf.",
    eyebrow: "text-[#15803d]",
  },
};

/** The Civil Service paper has five parts; the LET has Gen Ed, Prof Ed and the majors. */
function groupsFor(track: Track): Group[] {
  if (track === "CSE") {
    return [
      {
        key: "cse-gi",
        label: "General Information",
        blurb: "1987 Constitution, RA 6713, peace and human rights, environment and current events.",
        match: (b) => b.subject === "General Information",
      },
      {
        key: "cse-verbal",
        label: "Verbal Ability",
        blurb: "English and Filipino: vocabulary, grammar, paragraph and reading comprehension.",
        match: (b) => b.subject === "Verbal Ability",
      },
      {
        key: "cse-num",
        label: "Numerical Ability",
        blurb: "Arithmetic, fractions, percentages, ratios, data interpretation — no calculator.",
        match: (b) => b.subject === "Numerical Ability",
      },
      {
        key: "cse-ana",
        label: "Analytical Ability",
        blurb: "Word analogy, logic, assumptions and conclusions, data interpretation. Professional paper.",
        match: (b) => b.subject === "Analytical Ability",
      },
      {
        key: "cse-cler",
        label: "Clerical Ability",
        blurb: "Filing, coding and spelling — the section that decides most Sub-Professional results.",
        match: (b) => b.subject === "Clerical Ability",
      },
    ];
  }

  return [
    {
      key: "gen",
      label: "General Education",
      blurb: "The 10 Gen Ed areas: communication, Filipino, history, Rizal, science, math and more.",
      match: (b) => b.subject === "General Education",
    },
    {
      key: "prof",
      label: "Professional Education",
      blurb: "The teaching side of the exam: foundations, assessment, curriculum, classroom management.",
      match: (b) => b.subject === "Professional Education",
    },
    {
      key: "major",
      label: "Majorship",
      blurb: "Your specialization paper — pick the one you filed for.",
      match: (b) => b.specialization !== null,
    },
  ];
}

function bookMeta(b: ShelfBook) {
  const hours = Math.max(1, Math.round(b.word_count / 250 / 60));
  return `${b.section_count} sections · ${hours} hours of reading`;
}

/** Short division / level tag so a major or a CSE paper says who it is for. */
function scopeTag(b: ShelfBook): string | null {
  if (b.level === "elementary") return "Elementary";
  if (b.level === "secondary") return "Secondary";
  if (b.level === "professional") return "Professional";
  if (b.level === "subprofessional") return "Sub-Professional";
  if (b.specialization) return "Elem & Sec";
  return null;
}

export default async function ReadingLibrary({ track }: { track: Track }) {
  const supabase = await createClient();
  const { user, subs, isAdmin } = await getUserContext();

  const { data } = await supabase.rpc("reading_shelf");
  // `track` arrives with supabase/cse-bank.sql; older rows/DBs fall back to the
  // slug prefix so the shelf never goes blank mid-migration.
  const all = ((data ?? []) as ShelfBook[]).map((b) => ({
    ...b,
    track: (b.track ?? (b.slug.startsWith("cse-") ? "CSE" : "LET")) as Track,
  }));

  // Each exam only ever sees its own books.
  const books = all.filter((b) => b.track === track);
  const other: Track = track === "CSE" ? "LET" : "CSE";

  const counts: Record<Track, number> = {
    LET: all.filter((b) => b.track === "LET").length,
    CSE: all.filter((b) => b.track === "CSE").length,
  };

  const exam = EXAMS[track];
  const subscribed = isAdmin || hasActiveSub(subs, track);
  const otherPass = hasActiveSub(subs, other);

  const totalSections = books.reduce((n, b) => n + b.section_count, 0);
  const totalWords = books.reduce((n, b) => n + b.word_count, 0);
  const overall = totalSections
    ? Math.round((books.reduce((n, b) => n + b.completed, 0) / totalSections) * 100)
    : 0;

  const groups = groupsFor(track)
    .map((g) => ({ ...g, list: books.filter(g.match) }))
    .filter((g) => g.list.length > 0);

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8 max-w-2xl">
        <p className={`mb-2 text-xs font-bold uppercase tracking-widest ${exam.eyebrow}`}>
          Read · {exam.code}
        </p>
        <h1 className="text-4xl font-black text-[#16331f] sm:text-5xl">{exam.heading}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-black uppercase tracking-wide ${
              track === "CSE"
                ? "border-[#16a34a] bg-[#dcfce7] text-[#15803d]"
                : "border-[#d4af37] bg-[#fef9c3] text-[#92400e]"
            }`}
          >
            {exam.emoji} {exam.code} · {exam.full}
          </span>
          <span className="text-[11px] font-semibold text-[#8aa08f]">
            {subscribed ? "Your pass unlocks this shelf." : "First section of every book is free."}
          </span>
        </p>
        <p className="mt-3 text-[15px] leading-relaxed text-[#4a6553]">
          {exam.blurb} {totalSections.toLocaleString()} sections,{" "}
          {Math.round(totalWords / 1000).toLocaleString()}k words — about{" "}
          {Math.round(totalWords / 250 / 60)} hours of reading if you go cover to cover.
        </p>
      </div>

      {/* Two shelves, one switch — so nobody has to guess where the other exam went. */}
      <div className="mb-8 grid gap-3 sm:grid-cols-2">
        {(["LET", "CSE"] as const).map((t) => {
          const active = t === track;
          const e = EXAMS[t];
          return (
            <Link
              key={t}
              prefetch={false}
              href={shelfHref(t)}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-2xl border p-3.5 transition ${
                active
                  ? t === "CSE"
                    ? "border-[#16a34a] bg-[#f0fdf4] shadow-sm"
                    : "border-[#d4af37] bg-[#fffdf4] shadow-sm"
                  : "border-[#d9e6d3] bg-white hover:border-[#16a34a]"
              }`}
            >
              <span className="text-xl leading-none">{e.emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-black text-[#16331f]">
                  {t} library
                </span>
                <span className="block truncate text-[11px] font-semibold text-[#5c7863]">
                  {e.full} · {counts[t]} {counts[t] === 1 ? "book" : "books"}
                </span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${
                  active ? "bg-[#16331f] text-white" : "bg-[#f1f7ec] text-[#4a6553]"
                }`}
              >
                {active ? "Here" : "Open"}
              </span>
            </Link>
          );
        })}
      </div>

      {user && subscribed && overall > 0 && (
        <div className="card mb-8 p-5">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-bold text-[#16331f]">Your {exam.code} reading progress</span>
            <span className="text-[#5c7863]">{overall}% of the {exam.code} library</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#e7efe1]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#15803d] to-[#d4af37]"
              style={{ width: `${overall}%` }}
            />
          </div>
        </div>
      )}

      {!user && (
        <div className="card mb-8 flex flex-col gap-3 border-[#f3e3b8] bg-[#fffdf4] p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-[#6b5a20]">
            <strong className="font-bold">First section of every {exam.code} book is free.</strong>{" "}
            Log in to keep your place; a {exam.code} pass unlocks the rest of this shelf.
          </p>
          <Link
            href={`/login?next=${shelfHref(track)}`}
            className="btn-primary whitespace-nowrap px-5 py-2.5 text-sm"
          >
            Log in
          </Link>
        </div>
      )}

      {/* A pass for the other exam does not unlock this one — say so plainly. */}
      {user && !subscribed && !isAdmin && otherPass && (
        <div className="card mb-8 flex flex-col gap-3 border-[#bfe3c8] bg-[#f0fdf4] p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-[#166534]">
            Your <strong className="font-bold">{other} pass</strong> opens the {other} shelf. The{" "}
            {exam.code} books need a {exam.code} pass.
          </p>
          <Link href="/pricing" className="btn-gold whitespace-nowrap px-5 py-2.5 text-sm">
            See {exam.code} plans
          </Link>
        </div>
      )}

      {books.length === 0 && (
        <p className="text-sm text-[#5c7863]">
          The {exam.code} shelf is being loaded — check back in a moment.
        </p>
      )}

      {groups.map((g) => (
        <section key={g.key} className="mb-12">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-xl font-black text-[#16331f]">{g.label}</h2>
            <span className="text-xs font-semibold uppercase tracking-wide text-[#8aa08f]">
              {g.list.length} {g.list.length === 1 ? "book" : "books"}
            </span>
          </div>
          <p className="mb-5 max-w-2xl text-sm text-[#5c7863]">{g.blurb}</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {g.list.map((b) => {
              const pct = b.section_count ? Math.round((b.completed / b.section_count) * 100) : 0;
              const locked = b.readable < b.section_count;
              const tag = scopeTag(b);
              return (
                <Link
                  key={b.id}
                  prefetch={false}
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
                  <p className="text-xs text-[#8aa08f]">
                    {tag && (
                      <span className="mr-2 rounded bg-[#f1f7ec] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#4a6553]">
                        {tag}
                      </span>
                    )}
                    {bookMeta(b)}
                  </p>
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
      ))}

      <p className="text-sm text-[#5c7863]">
        Looking for the other exam?{" "}
        <Link href={shelfHref(other)} className="font-bold text-[#15803d] underline">
          Open the {other} reading materials →
        </Link>
      </p>
    </div>
  );
}
