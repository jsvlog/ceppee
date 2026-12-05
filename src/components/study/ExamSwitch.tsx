"use client";

import Link from "next/link";
import type { Track } from "@/lib/types";
import { levelsFor, specializationsFor } from "@/lib/exam";

const EXAM = {
  LET: {
    emoji: "🍎",
    short: "LET",
    full: "Licensure Exam for Teachers",
    on: "border-[#d4af37] bg-[#fef9c3] text-[#92400e]",
    dot: "bg-[#ca8a04]",
  },
  CSE: {
    emoji: "🏛️",
    short: "CSE",
    full: "Civil Service Exam",
    on: "border-[#16a34a] bg-[#dcfce7] text-[#15803d]",
    dot: "bg-[#16a34a]",
  },
} as const;

/**
 * Which exam am I practising? Flashcards, drills and mistakes exist separately
 * per exam and the URLs already carry the track — but nothing on the page said
 * so, so a deck of LET Gen Ed cards read as "everything mixed together".
 *
 * This bar names the exam that is being shown and switches to the other one,
 * carrying the level (and the majorship, which only LET has).
 */
export default function ExamSwitch({
  track,
  page,
  level,
  major,
}: {
  track: Track;
  /** The tool this bar sits on — /study/<track>/<page>. */
  page: "drill" | "flashcards" | "mistakes";
  level: string;
  major?: string | null;
}) {
  const href = (t: Track, lv?: string) => {
    // The level has to exist in the track we are landing on: CSE's "professional"
    // means nothing at LET, so fall back to that exam's first paper.
    const targetLevels = levelsFor(t);
    const want = lv ?? level;
    const levelOut = targetLevels.some((l) => l.key === want) ? want : targetLevels[0].key;
    const q = new URLSearchParams({ level: levelOut });
    // A majorship only survives the hop when the level we are landing on sits it.
    if (t === "LET" && major && specializationsFor(levelOut).includes(major)) q.set("major", major);
    return `/study/${t.toLowerCase()}/${page}?${q.toString()}`;
  };

  const levels = levelsFor(track);

  return (
    <div className="mb-4 rounded-2xl border border-[#d9e6d3] bg-white px-3 py-2.5 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-[11px] font-black uppercase tracking-widest text-[#5c7863]">Exam</span>
        <div className="flex gap-1.5">
          {(Object.keys(EXAM) as Track[]).map((t) => {
            const on = t === track;
            const e = EXAM[t];
            return (
              <Link
                key={t}
                href={href(t)}
                aria-current={on ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-xs font-black transition ${
                  on ? e.on : "border-[#e6efe1] bg-white text-[#5c7863] hover:border-[#d4af37]"
                }`}
              >
                <span>{e.emoji}</span>
                {e.short}
              </Link>
            );
          })}
        </div>
        <span className="ml-auto flex items-center gap-1.5 text-[11px] font-semibold text-[#5c7863]">
          <span className={`h-2 w-2 rounded-full ${EXAM[track].dot}`} />
          Showing {EXAM[track].short} only — {EXAM[track].full}
        </span>
      </div>

      {/* Both exams have two papers (CSE Professional / Sub-Professional, LET
          Elementary / Secondary) and each carries its own subjects — Clerical
          Ability is only on the Sub-Professional paper, so without this switch
          the setup screen was stuck on whichever division the URL named. */}
      {levels.length > 1 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#eef4ea] pt-2">
          <span className="text-[11px] font-black uppercase tracking-widest text-[#5c7863]">
            {track === "CSE" ? "Division" : "Level"}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {levels.map((l) => {
              const on = l.key === level;
              return (
                <Link
                  key={l.key}
                  href={href(track, l.key)}
                  aria-current={on ? "page" : undefined}
                  className={`rounded-full border-2 px-3 py-1 text-xs font-black transition ${
                    on ? EXAM[track].on : "border-[#e6efe1] bg-white text-[#5c7863] hover:border-[#d4af37]"
                  }`}
                >
                  {l.short}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
