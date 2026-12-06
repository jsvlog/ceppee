"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { specializationsFor } from "@/lib/exam";
import type { Track } from "@/lib/types";

export interface SetupSubject {
  key: string;
  icon: string;
  note: string;
  count: number;
}

/** One majorship this student's pass covers, with how many items it holds. */
export interface SetupMajor {
  key: string;
  count: number;
}

const COUNTS = [10, 20, 30, 50, 100];
const DIFFS = [
  { v: 0, label: "Mixed (recommended)" },
  { v: 1, label: "Easy only" },
  { v: 2, label: "Average only" },
  { v: 3, label: "Hard only" },
];

export default function DrillSetup({
  mode,
  track,
  level,
  major: majorFromUrl,
  subjects,
  majors,
  initialSubjects,
  notice,
  basePath,
}: {
  mode: "drill" | "flashcards";
  track: Track;
  level: string;
  major: string | null;
  subjects: SetupSubject[];
  /** Majorships the pass covers (LET only; empty on CSE). */
  majors: SetupMajor[];
  /** Papers to pre-tick — used when the URL asked for a paper that needs a major. */
  initialSubjects?: string[];
  notice?: string;
  basePath: string;
}) {
  const router = useRouter();
  const available = subjects.filter((s) => s.count > 0);
  const hasSpec = available.some((s) => s.key === "Specialization");

  const [picked, setPicked] = useState<string[]>(() => {
    if (initialSubjects?.length) {
      const keep = initialSubjects.filter((k) => available.some((s) => s.key === k));
      if (keep.length) return keep;
    }
    // The Specialization paper holds only one major's items, so a deck opened
    // without a known major starts on the shared papers; ticking it opens the
    // majorship picker instead of mixing every major together.
    const keys = available
      .filter((s) => s.key !== "Specialization" || majorFromUrl)
      .map((s) => s.key);
    return keys.length ? keys : available.map((s) => s.key);
  });
  const [major, setMajor] = useState<string | null>(majorFromUrl ?? null);
  const [count, setCount] = useState(mode === "flashcards" ? 30 : 20);
  const [difficulty, setDifficulty] = useState(0);
  const [timed, setTimed] = useState(false);

  const wantsSpec = picked.includes("Specialization");
  const showMajors = wantsSpec && hasSpec && majors.length > 0;
  const needsMajor = showMajors && !major;

  const countOf = (key: string) => {
    if (key === "Specialization" && major) return majors.find((m) => m.key === major)?.count ?? 0;
    return subjects.find((s) => s.key === key)?.count ?? 0;
  };

  const total = picked.reduce((sum, k) => sum + countOf(k), 0);
  const ready = picked.length > 0 && total > 0 && !needsMajor;

  const start = () => {
    const p = new URLSearchParams({ level, subjects: picked.join(","), count: String(count) });
    if (major) p.set("major", major);
    if (difficulty) p.set("difficulty", String(difficulty));
    if (mode === "drill" && timed) p.set("timed", "1");
    router.push(`${basePath}?${p.toString()}`);
  };

  let step = 1;
  const sectionsStep = step++;
  const majorStep = showMajors ? step++ : null;
  const countStep = step++;
  const diffStep = step++;

  return (
    <div className="card p-6 sm:p-8">
      <h1 className="mb-1 text-2xl font-black text-[#16331f]">
        {mode === "flashcards" ? "🃏 Build your flashcard deck" : "🎯 Build your drill"}
      </h1>
      <span
        className={`mb-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-black uppercase tracking-wide ${
          track === "LET"
            ? "border-[#d4af37] bg-[#fef9c3] text-[#92400e]"
            : "border-[#16a34a] bg-[#dcfce7] text-[#15803d]"
        }`}
      >
        {track === "LET" ? "🍎 LET · Licensure Exam for Teachers" : "🏛️ CSE · Civil Service Exam"}
      </span>
      <p className="mb-6 text-sm text-[#5c7863]">
        {mode === "flashcards"
          ? "Flip through questions like cards. Items you mark “I don’t know” come back at the end."
          : "Pick the sections you want to practice. Every answer is explained right away."}
      </p>

      {notice && (
        <p className="mb-6 rounded-2xl border-2 border-[#d4af37] bg-[#fef9c3] px-4 py-3 text-sm font-semibold text-[#92400e]">
          {notice}
        </p>
      )}

      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-[#5c7863]">
        {sectionsStep}. Which sections?
      </h2>
      <div className="mb-6 space-y-2">
        {subjects.map((s) => {
          const on = picked.includes(s.key);
          const disabled = s.count === 0;
          const isSpec = s.key === "Specialization";
          return (
            <button
              key={s.key}
              disabled={disabled}
              onClick={() =>
                setPicked((p) => (on ? p.filter((x) => x !== s.key) : [...p, s.key]))
              }
              className={`flex w-full items-start gap-3 rounded-2xl border-2 px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                on ? "border-[#16a34a] bg-[#dcfce7]" : "border-[#d9e6d3] bg-white hover:border-[#d4af37]"
              }`}
            >
              <span className="text-xl">{s.icon}</span>
              <span className="flex-1">
                <span className="block text-sm font-bold text-[#16331f]">
                  {s.key}
                  {isSpec && major ? ` · ${major}` : ""}
                </span>
                <span className="block text-xs text-[#5c7863]">
                  {isSpec && showMajors && !major
                    ? "Pick your majorship below — only that major’s items are served."
                    : s.note}
                </span>
              </span>
              <span className="shrink-0 text-xs font-bold text-[#15803d]">
                {countOf(s.key) > 0 ? `${countOf(s.key)} items` : "soon"}
              </span>
            </button>
          );
        })}
      </div>

      {showMajors && (
        <>
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wider text-[#5c7863]">
            {majorStep}. Which majorship?
          </h2>
          <p className="mb-3 text-xs text-[#5c7863]">
            The Specialization subtest is one paper. Pick the major you filed for — only the majors
            your pass covers are listed here.
          </p>
          <div className="mb-6 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {majors.map((m) => {
              const on = major === m.key;
              return (
                <button
                  key={m.key}
                  onClick={() => setMajor(on ? null : m.key)}
                  className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition ${
                    on ? "border-[#16a34a] bg-[#dcfce7]" : "border-[#d9e6d3] bg-white hover:border-[#d4af37]"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-black ${
                      on ? "border-[#16a34a] bg-[#16a34a] text-white" : "border-[#c7d8c2] bg-white text-transparent"
                    }`}
                  >
                    ✓
                  </span>
                  <span className="flex-1">
                    <span className="block text-sm font-bold text-[#16331f]">{m.key}</span>
                    <span className="block text-xs text-[#5c7863]">
                      {m.count > 0 ? `${m.count} items` : "soon"}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {wantsSpec && hasSpec && majors.length === 0 && (
        <p className="mb-6 rounded-2xl border-2 border-[#f59e0b] bg-[#fffbeb] px-4 py-3 text-sm font-semibold text-[#b45309]">
          Your pass does not include a Specialization paper. Add your majorship from Plans &amp;
          Passes, or untick Specialization and carry on with the shared papers.
        </p>
      )}

      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-[#5c7863]">
        {countStep}. How many items?{" "}
        <span className="font-normal normal-case text-[#94a896]">
          ({total} available in your selection
          {wantsSpec ? ` · Specialization: ${major ?? "pick your major"}` : ""})
        </span>
      </h2>
      <div className="mb-6 flex flex-wrap gap-2">
        {COUNTS.map((c) => (
          <button
            key={c}
            onClick={() => setCount(c)}
            className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
              count === c ? "bg-[#16331f] text-white" : "border border-[#d9e6d3] bg-white text-[#3d5c44] hover:border-[#d4af37]"
            }`}
          >
            {c}
          </button>
        ))}
        <span className="self-center text-xs text-[#5c7863]">
          (we use whatever exists if the bank has fewer)
        </span>
      </div>

      {mode === "drill" && (
        <>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-[#5c7863]">{diffStep}. Difficulty</h2>
          <div className="mb-6 flex flex-wrap gap-2">
            {DIFFS.map((d) => (
              <button
                key={d.v}
                onClick={() => setDifficulty(d.v)}
                className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
                  difficulty === d.v ? "bg-[#16331f] text-white" : "border border-[#d9e6d3] bg-white text-[#3d5c44] hover:border-[#d4af37]"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          <label className="mb-6 flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-[#d9e6d3] bg-white px-4 py-3">
            <input
              type="checkbox"
              checked={timed}
              onChange={(e) => setTimed(e.target.checked)}
              className="mt-1 h-4 w-4"
            />
            <span>
              <span className="block text-sm font-bold text-[#16331f]">⏱️ Time me (mock-style)</span>
              <span className="block text-xs text-[#5c7863]">
                No answers until you submit, and the score is saved to your history. Untick it for instant explanations.
              </span>
            </span>
          </label>
        </>
      )}

      <button onClick={start} disabled={!ready} className="btn-primary w-full px-8 py-4 text-base disabled:opacity-50">
        {needsMajor
          ? "Pick your majorship first →"
          : ready
            ? `${mode === "flashcards" ? "Start Flashcards" : timed ? "Start Timed Drill" : "Start Drill"} →`
            : "Nothing to practice yet — the bank is still empty"}
      </button>
    </div>
  );
}