"use client";

import Link from "next/link";
import type { Track } from "@/lib/types";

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
  const href = (t: Track) => {
    const q = new URLSearchParams();
    if (level) q.set("level", level);
    if (t === "LET" && major) q.set("major", major);
    const qs = q.toString();
    return `/study/${t.toLowerCase()}/${page}${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-[#d9e6d3] bg-white px-3 py-2.5 shadow-sm">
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
  );
}
