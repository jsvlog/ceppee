"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { shelfHref } from "@/lib/reading";
import {
  levelLabel,
  levelsFor,
  passingPctFor,
  specializationsFor,
  subjectIcon,
  subjectsFor,
  timedMinutes,
} from "@/lib/exam";
import {
  buildCampaignRegions,
  computePlayerStats,
  type AttemptSummary,
  type CampaignNode,
} from "@/lib/game";
import type {
  BankStat,
  Exam,
  ExamAttempt,
  Level,
  SetCatalogRow,
  SubjectProgress,
  Subscription,
  Track,
} from "@/lib/types";
import { canAccess, canAccessExam } from "@/lib/access";

type HubTab = "campaign" | "arena";

export interface TrackGameHubProps {
  trackKey: Track;
  trackSlug: string;
  initialLevel: Level;
  initialMajor: string | null;
  subscribed: boolean;
  /** The caller's subscription rows — decides per-subject locks (plans v2). */
  subs: Subscription[];
  isAdmin: boolean;
  isSignedIn: boolean;
  stats: BankStat[];
  allSets: SetCatalogRow[];
  attempts: ExamAttempt[];
  mastery: SubjectProgress[];
  exams: Exam[];
  /** The caller's weekly standing, for the leaderboard card. Null = not ranked yet. */
  weeklyRank: { rank: number; players: number } | null;
}

const QUICK_COUNTS = [10, 20, 30, 50];

/**
 * The majorship this browser picked last time, remembered per level so a
 * returning student does not re-pick it every visit. Writing `null` forgets it —
 * that is how a BEEd taker says "I sit no specialization paper" and makes it
 * stick instead of being restored on the next render.
 */
function rememberedMajor(level: string, value: string | null) {
  try {
    const key = `ceppee_major_${level}`;
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    /* storage can be blocked — not worth failing the page over */
  }
}

export default function TrackGameHub(props: TrackGameHubProps) {
  const {
    trackKey, trackSlug, initialLevel, initialMajor, subscribed, subs, isAdmin, isSignedIn,
    stats, allSets, attempts, mastery, exams, weeklyRank,
  } = props;

  const isLET = trackKey === "LET";
  const isCSE = !isLET;
  const passingPct = passingPctFor(trackKey);
  const levelOptions = levelsFor(trackKey);

  const [levelKey, setLevelKey] = useState<Level>(initialLevel);
  const [major, setMajor] = useState<string | null>(initialMajor);
  const [tab, setTab] = useState<HubTab>("campaign");
  const [quickCount, setQuickCount] = useState(20);
  const [openRegion, setOpenRegion] = useState<number>(1);

  const subjects = useMemo(() => subjectsFor(trackKey, levelKey), [trackKey, levelKey]);
  const majorOptions = useMemo(() => (isLET ? specializationsFor(levelKey) : []), [isLET, levelKey]);
  const majorRequired = isLET && levelKey === "secondary";

  const setsFor = useCallback(
    (subjectKey: string, level: Level, maj: string | null) =>
      allSets.filter((s) => {
        if (s.level !== "both" && s.level !== level) return false;
        if (s.subject !== subjectKey) return false;
        if (subjectKey === "Specialization") return maj !== null && s.specialization === maj;
        return true;
      }),
    [allSets]
  );

  /** Which paper this pass actually covers — the same rule as the SQL. */
  const ownsSubject = useCallback(
    (subjectKey: string, level: Level, maj: string | null) =>
      canAccess(subs, {
        track: trackKey,
        level,
        subject: subjectKey,
        specialization: subjectKey === "Specialization" ? maj : null,
      }),
    [subs, trackKey]
  );

  // Open on a paper that holds items AND is in this pass: a ₱299 majorship
  // student should land on their own campaign, not on a locked Gen Ed map.
  const [activeSubject, setActiveSubject] = useState<string>(() => {
    const list = subjectsFor(trackKey, initialLevel);
    const withSets = list.filter((s) => setsFor(s.key, initialLevel, initialMajor).length > 0);
    const owned = withSets.find((s) => ownsSubject(s.key, initialLevel, initialMajor));
    return (owned ?? withSets[0] ?? list[0])?.key ?? "";
  });

  // Remember the majorship per level so a returning student does not re-pick it.
  useEffect(() => {
    if (!isLET) return;
    if (initialMajor && majorOptions.includes(initialMajor)) return;
    try {
      const saved = window.localStorage.getItem(`ceppee_major_${levelKey}`);
      if (saved && majorOptions.includes(saved) && saved !== major) setMajor(saved);
    } catch {
      /* storage can be blocked — not worth failing the page over */
    }
  }, [isLET, levelKey, initialMajor, majorOptions, major]);

  // A ₱299 majorship pass names exactly ONE major, so the hub can open that
  // paper by itself — otherwise a majorship student lands on a Gen Ed map they
  // have to unlock. Only fires when exactly one major is owned: a BEED / BSED
  // pass owns none or all of them, and a cleared picker must stay cleared.
  useEffect(() => {
    if (!isLET || major) return;
    const owned = specializationsFor(levelKey).filter((m) => ownsSubject("Specialization", levelKey, m));
    if (owned.length === 1) {
      rememberedMajor(levelKey, owned[0]);
      setMajor(owned[0]);
      setActiveSubject("Specialization");
    }
  }, [isLET, major, levelKey, ownsSubject]);

  const applySelection = useCallback(
    (nextLevel: Level, nextMajor: string | null) => {
      const allowed = isLET ? specializationsFor(nextLevel) : [];
      const validMajor = nextMajor && allowed.includes(nextMajor) ? nextMajor : null;

      setLevelKey(nextLevel);
      setMajor(validMajor);

      const nextSubjects = subjectsFor(trackKey, nextLevel);
      const keep = nextSubjects.some(
        (s) => s.key === activeSubject && setsFor(s.key, nextLevel, validMajor).length > 0
      );
      if (!keep) {
        const withSets = nextSubjects.filter((s) => setsFor(s.key, nextLevel, validMajor).length > 0);
        const owned = withSets.find((s) => ownsSubject(s.key, nextLevel, validMajor));
        setActiveSubject((owned ?? withSets[0] ?? nextSubjects[0])?.key ?? "");
      }

      try {
        if (validMajor) rememberedMajor(nextLevel, validMajor);
        const p = new URLSearchParams({ level: nextLevel });
        if (validMajor) p.set("major", validMajor);
        window.history.replaceState(null, "", `/review/${trackSlug}?${p.toString()}`);
      } catch {
        /* ignore */
      }
    },
    [activeSubject, isLET, setsFor, trackKey, trackSlug, ownsSubject]
  );

  // Back/forward still moves between levels & majors: re-read the URL on popstate.
  useEffect(() => {
    const sync = () => {
      const p = new URLSearchParams(window.location.search);
      const lvl = levelsFor(trackKey).find((l) => l.key === p.get("level"))?.key;
      if (!lvl) return;
      const maj = p.get("major");
      const allowed = isLET ? specializationsFor(lvl) : [];
      setLevelKey(lvl as Level);
      setMajor(maj && allowed.includes(maj) ? maj : null);
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [isLET, trackKey]);

  const player = useMemo(() => computePlayerStats(attempts, passingPct), [attempts, passingPct]);

  const visibleSets = useMemo(
    () => setsFor(activeSubject, levelKey, major),
    [setsFor, activeSubject, levelKey, major]
  );

  // CSE picks no paper: the Mock Test folder already IS the campaign, one full
  // paper per file, so the map lists the mocks themselves.
  const mockSets = useMemo(
    () => allSets.filter((s) => (s.level === "both" || s.level === levelKey) && s.subject === "Mock Test"),
    [allSets, levelKey]
  );

  // Everything the current division + majorship unlocks, across all subjects —
  // what the "Now viewing" summary describes.
  const selectionSets = useMemo(
    () =>
      allSets.filter(
        (s) =>
          (s.level === "both" || s.level === levelKey) &&
          (s.subject !== "Specialization" || (major !== null && s.specialization === major))
      ),
    [allSets, levelKey, major]
  );

  // The map is drawn for ONE paper, so its lock state is that paper's — not the
  // track's. A ₱299 English pass must see Gen Ed / Prof Ed campaigns locked
  // instead of clicking into a paper the database will refuse to serve.
  const campaignUnlocked = useMemo(() => {
    if (isAdmin || isCSE) return subscribed;
    return canAccess(subs, {
      track: trackKey,
      level: levelKey,
      subject: activeSubject === "Specialization" ? "Specialization" : activeSubject,
      specialization: activeSubject === "Specialization" ? major : null,
    });
  }, [isAdmin, isCSE, subscribed, subs, trackKey, levelKey, activeSubject, major]);

  const regions = useMemo(
    () =>
      buildCampaignRegions(isCSE ? mockSets : visibleSets, attempts, {
        passingPct,
        subscribed: campaignUnlocked,
        regionSize: 5,
      }),
    [isCSE, mockSets, visibleSets, attempts, passingPct, campaignUnlocked]
  );

  // Follow the active region when the student switches subject / majorship.
  useEffect(() => {
    const withCurrent = regions.find((r) => r.nodes.some((n) => n.state === "current"));
    setOpenRegion(withCurrent ? withCurrent.regionNo : regions[0]?.regionNo ?? 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSubject, levelKey, major, regions.length]);

  const subjectItems = (subjectKey: string) => {
    const own = allSets
      .filter(
        (s) =>
          (s.level === "both" || s.level === levelKey) &&
          s.subject === subjectKey &&
          (subjectKey !== "Specialization" || (major !== null && s.specialization === major))
      )
      .reduce((sum, s) => sum + s.live, 0);
    if (own > 0) return own;
    return stats
      .filter((s) => (s.level === "both" || s.level === levelKey) && s.subject === subjectKey)
      .reduce((sum, s) => sum + Number(s.accessible ?? 0), 0);
  };

  const masteryFor = (subjectKey: string) => mastery.find((m) => m.subject === subjectKey)?.pct ?? 0;

  const studyHref = (mode: string, extra: Record<string, string> = {}) => {
    const p = new URLSearchParams({ level: levelKey, ...extra });
    if (major) p.set("major", major);
    return `/study/${trackSlug}/${mode}?${p.toString()}`;
  };
  // Every "unlock" link goes to the plan picker for THIS track and level — the
  // dashboard is where you manage a pass, not where you buy one.
  const gateHref = `/pricing?track=${trackKey}&level=${levelKey}`;

  const levelExams = exams.filter(
    (e) =>
      (e.level === levelKey || e.level === "both") &&
      // A majorship mock belongs to the major picked in the top bar; listing
      // every major's paper here buried the two papers everyone sits.
      (!e.specialization || e.specialization === major)
  );
  const mocks = levelExams.filter((e) => e.mode === "mock");
  const samplers = exams.filter((e) => e.is_free_preview);

  const primaryBtn = isLET ? "btn-arcade-gold" : "btn-arcade-green";
  const accentText = isLET ? "text-[#b45309]" : "text-[#15803d]";
  const accentSoft = isLET ? "bg-[#fef9c3]" : "bg-[#dcfce7]";
  const hero = isLET
    ? "from-[#b45309] via-[#ca8a04] to-[#15803d]"
    : "from-[#14532d] via-[#15803d] to-[#ca8a04]";

  const TABS: { id: HubTab; icon: string; label: string; badge: string }[] = [
    { id: "campaign", icon: "🗺️", label: "Campaign Map", badge: isLET ? `${visibleSets.length} sets` : `${mockSets.length} mock${mockSets.length === 1 ? "" : "s"}` },
    // LET has no Quick Arena: Flashcards and Subject Drills already sit in the
    // left drawer under LET, so the tab was a second copy of the same two links.
    // CSE keeps it — its drawer group is newer and the arena still carries the
    // sampler and the blueprint mocks.
    ...(isCSE ? [{ id: "arena" as const, icon: "⚡", label: "Quick Arena", badge: "Drills" }] : []),
  ];

  return (
    <div>
      {/* ============================== HUD ============================== */}
      <section className={`relative overflow-hidden bg-gradient-to-br ${hero} py-8 text-white shadow-lg`}>
        <div className="orb orb-green -left-24 -top-24 opacity-40" />
        <div className="orb orb-gold -bottom-24 -right-24 opacity-40" />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div>
              <div className="mb-2 inline-flex flex-wrap items-center gap-2 rounded-full bg-black/25 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-white">
                <span>{isLET ? "🍎" : "🏛️"}</span>
                <span>{isLET ? "Licensure Exam for Teachers" : "Civil Service Exam"}</span>
                <span>·</span>
                <span>{levelLabel(trackKey, levelKey)}</span>
                {major && <span className="text-[#fef08a]">· {major}</span>}
              </div>
              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{trackKey} Campaign Arena</h1>
              <p className="mt-1 max-w-2xl text-sm text-white/90">
                {subscribed
                  ? "Clear a set at the passing mark to light up the next node, earn stars, and keep your streak alive."
                  : "The free sampler is open. Plans are ₱299 for a single subject, or a complete package — one payment, until exam day."}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Link href={shelfHref(trackKey)} className="btn-arcade-surface px-5 py-3 text-sm">
                📖 {trackKey} reading library
              </Link>
              {!subscribed && (
                <Link href={gateHref} className="btn-arcade-surface px-6 py-3 text-sm text-[#16331f]">
                  🔓 See the plans
                </Link>
              )}
            </div>
          </div>

          {/* Player HUD */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/20 bg-black/20 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-white/75">
                <span>Rank · Lv.{player.level}</span>
                <span>{player.rankIcon}</span>
              </div>
              <div className="mt-1 truncate text-sm font-black text-white">{player.rankTitle}</div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/30">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#4ade80] to-[#facc15]"
                  style={{ width: `${player.levelProgressPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-white/20 bg-black/20 p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/75">Total XP</div>
              <div className="mt-1 text-2xl font-black text-[#fef08a]">⚡ {player.xp.toLocaleString()}</div>
              <div className="mt-1 text-[11px] text-white/75">
                {player.xpForNextLevel - player.xpInLevel} XP to Lv.{player.level + 1}
              </div>
            </div>

            <div className="rounded-2xl border border-white/20 bg-black/20 p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/75">Study streak</div>
              <div className="mt-1 text-2xl font-black text-white">
                🔥 {player.streakDays} {player.streakDays === 1 ? "day" : "days"}
              </div>
              <div className="mt-1 text-[11px] text-white/75">{player.totalAnswered.toLocaleString()} items answered</div>
            </div>

            <div className="rounded-2xl border border-white/20 bg-black/20 p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/75">Papers cleared</div>
              <div className="mt-1 text-2xl font-black text-[#86efac]">🏆 {player.examsPassed}</div>
              <div className="mt-1 text-[11px] text-white/75">Target {passingPct}% to clear</div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== LEVEL / MAJORSHIP CONTROL BAR ==================== */}
      <section className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 lg:px-8">
        <div className="game-card p-4 sm:p-5">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-stretch lg:gap-6">
            <div className="min-w-0 lg:shrink-0">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#5c7863]">1. Division</span>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${accentSoft} ${accentText}`}>
                  ✓ {levelLabel(trackKey, levelKey)} — selected
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {levelOptions.map((l, i) => {
                  const active = l.key === levelKey;
                  // "Elementary (Grades 1–6)" -> name + the parenthetical detail.
                  const [mainName, ...rest] = l.short.split(" (");
                  const detail = rest.length ? rest.join(" (").replace(/\)\s*$/, "") : "";
                  return (
                    <button
                      key={l.key}
                      type="button"
                      onClick={() => applySelection(l.key, major)}
                      aria-pressed={active}
                      className={`relative flex flex-col items-start gap-1 rounded-2xl px-4 py-3 text-left transition sm:min-w-[190px] ${
                        active
                          ? "border-2 border-[#0b1f13] border-b-[6px] bg-[#16331f] text-white shadow-lg"
                          : "border-2 border-[#d9e6d3] border-b-[6px] bg-white text-[#3d5c44] hover:border-[#16a34a] hover:bg-[#f6faf4]"
                      }`}
                    >
                      <span className="flex items-start gap-1.5 text-sm font-black leading-tight">
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${
                            active ? "bg-[#4ade80] text-[#0b1f13]" : "bg-[#eef4ea] text-[#94a896]"
                          }`}
                        >
                          {active ? "✓" : i + 1}
                        </span>
                        <span>
                          {mainName}
                          {detail && (
                            <span className={`block text-[11px] font-semibold ${active ? "text-[#bbf7d0]" : "text-[#94a896]"}`}>
                              {detail}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className={`text-[11px] font-semibold ${active ? "text-[#bbf7d0]" : "text-[#94a896]"}`}>
                        {active ? "You are studying this" : "Tap to switch"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {majorOptions.length > 0 && (
              <div className="flex w-full flex-col gap-2 lg:w-72 lg:shrink-0 lg:justify-between lg:border-l lg:border-[#e2ece0] lg:pl-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#5c7863]">
                    2. Majorship{majorRequired ? "" : " (optional)"}
                  </span>
                  {!major && majorRequired && (
                    <span className="rounded-full bg-[#fef3c7] px-2 py-0.5 text-[10px] font-black uppercase text-[#92400e]">
                      not picked yet
                    </span>
                  )}
                </div>
                <select
                  aria-label="Choose your majorship"
                  value={major ?? ""}
                  onChange={(e) => {
                    const next = e.target.value || null;
                    // "No majorship" has to stick: otherwise the restore effect
                    // below reads the majorship this browser saved last time and
                    // snaps the BEEd taker straight back onto a specialization
                    // paper they do not sit.
                    if (!next) rememberedMajor(levelKey, null);
                    applySelection(levelKey, next);
                  }}
                  className="input-warm font-bold"
                >
                  <option value="">{majorRequired ? "— Pick your majorship —" : "— No majorship (plain BEEd) —"}</option>
                  {majorOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] leading-snug text-[#5c7863]">
                  {majorRequired
                    ? "Each majorship is a separate 150-item paper."
                    : "Only BSNEd / BECEd takers sit a specialization paper."}
                </span>
              </div>
            )}

            {/* Mirrors the two choices above so the bar never reads as a form you
                still have to fill in — it also fills the dead space on wide screens. */}
            <div className="hidden min-w-0 flex-col gap-1.5 lg:flex lg:w-56 lg:shrink-0 lg:justify-between lg:border-l lg:border-[#e2ece0] lg:pl-6">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#94a896]">Now viewing</span>
              <span className="flex flex-wrap items-center gap-1.5 text-sm font-black text-[#16331f]">
                <span className={`rounded-md px-2 py-0.5 text-[11px] ${accentSoft} ${accentText}`}>{trackKey}</span>
                {levelLabel(trackKey, levelKey).replace(`${trackKey} `, "")}
                {major && (
                  <>
                    <span className="text-[#94a896]">·</span>
                    <span className="break-words">{major}</span>
                  </>
                )}
              </span>
              <span className="text-[11px] font-semibold text-[#5c7863]">
                {isLET
                  ? `${selectionSets.length} papers · ${selectionSets.reduce((n, s) => n + s.live, 0).toLocaleString()} items`
                  : `${mockSets.length} mock ${mockSets.length === 1 ? "paper" : "papers"} · ${mockSets
                      .reduce((n, s) => n + s.live, 0)
                      .toLocaleString()} items`}
              </span>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-b-2 border-[#d9e6d3] pb-3">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-pressed={active}
                className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold transition sm:px-5 ${
                  active
                    ? "bg-[#16331f] text-white shadow-md"
                    : "border border-[#d9e6d3] bg-white text-[#3d5c44] hover:border-[#d4af37]"
                }`}
              >
                <span className="text-lg">{t.icon}</span>
                <span>{t.label}</span>
                <span
                  className={`hidden rounded-full px-2 py-0.5 text-[10px] font-black uppercase sm:inline ${
                    active ? "bg-[#ca8a04] text-white" : `${accentSoft} ${accentText}`
                  }`}
                >
                  {t.badge}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ============================== CAMPAIGN ============================== */}
      {tab === "campaign" && (
        <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#5c7863]">
                {isLET ? "Pick a subject campaign" : "Mock test campaign"}
              </h2>
              <p className="mt-1 text-xs font-semibold text-[#94a896]">
                {isLET
                  ? "👆 Tap a card — the map below switches to that subject."
                  : "Every mock is a full paper in exam order — clear one to unlock the next."}
              </p>
            </div>
            <span className="text-xs font-bold text-[#5c7863]">
              {isLET
                ? `${allSets.length} papers across all subjects`
                : `${mockSets.length} mock ${mockSets.length === 1 ? "paper" : "papers"} · ${mockSets
                    .reduce((n, s) => n + s.live, 0)
                    .toLocaleString()} items`}
            </span>
          </div>

          {!isCSE && (
          <div
            role="radiogroup"
            aria-label={isLET ? "Choose a subject campaign" : "Choose a paper"}
            className={`mb-8 grid grid-cols-1 gap-3 ${subjects.length > 1 ? "sm:grid-cols-3" : ""}`}
          >
            {subjects.map((s) => {
              const selected = activeSubject === s.key;
              const count = subjectItems(s.key);
              const pct = masteryFor(s.key);
              const isSpec = s.key === "Specialization";
              return (
                <button
                  key={s.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setActiveSubject(s.key)}
                  className={`group flex flex-col rounded-2xl border-2 p-4 text-left transition ${
                    selected
                      ? "border-[#16a34a] border-b-[6px] bg-[#f0fdf4] shadow-md"
                      : "border-[#d9e6d3] border-b-[6px] bg-white hover:-translate-y-0.5 hover:border-[#16a34a] hover:bg-[#fbfdf9] hover:shadow-lg"
                  }`}
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                          selected
                            ? "border-[#16a34a] bg-[#16a34a]"
                            : "border-[#c9dcc4] bg-white group-hover:border-[#16a34a]"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${selected ? "bg-white" : "bg-transparent"}`} />
                      </span>
                      <span className="text-2xl">{s.icon}</span>
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                        selected
                          ? "bg-[#16a34a] text-white"
                          : "border border-[#e2ece0] bg-[#f6faf4] text-[#5c7863]"
                      }`}
                    >
                      {isSpec && !major ? "Pick major" : `${count.toLocaleString()} items`}
                    </span>
                  </div>
                  <div className="text-base font-black text-[#16331f]">
                    {isSpec && major ? `Majorship · ${major}` : s.key}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-[#5c7863]">{s.note}</p>
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-[11px] font-bold text-[#5c7863]">
                      <span>Mastery</span>
                      <span>{pct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#e2ece0]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#16a34a] to-[#eab308]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#e2ece0] pt-2 text-[11px] font-extrabold">
                    <span className="text-[#94a896]">
                      {isLET ? `${setsFor(s.key, levelKey, major).length} papers` : `${count.toLocaleString()} items`}
                    </span>
                    {selected ? (
                      <span className="px-2 py-1 text-[#15803d]">✓ You are here</span>
                    ) : (
                      <span className="rounded-lg border border-[#c9dcc4] bg-white px-2 py-1 text-[#15803d] transition group-hover:border-[#16a34a] group-hover:bg-[#16a34a] group-hover:text-white">
                        Select {isLET ? "this campaign" : "this paper"} →
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          )}

          {/* Specialization without a majorship: offer the majors as buttons. */}
          {activeSubject === "Specialization" && !major && (
            <div className="game-card mb-8 border-[#eab308] bg-[#fffbeb] p-6 text-center">
              <div className="mb-2 text-4xl">🎯</div>
              <h3 className="text-lg font-black text-[#16331f]">Pick your majorship to reveal that campaign</h3>
              <p className="mx-auto mb-4 mt-1 max-w-lg text-xs text-[#5c7863]">
                Each majorship is its own set of 150-item papers, exactly like the real subtest.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {majorOptions.map((m) => (
                  <button key={m} type="button" onClick={() => applySelection(levelKey, m)} className="btn-arcade-gold px-4 py-2 text-xs">
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* The map itself */}
          {regions.length > 0 ? (
            <div className="space-y-5">
              {regions.map((region) => {
                const isOpen = openRegion === region.regionNo;
                const hasCurrent = region.nodes.some((n) => n.state === "current");
                const cleared = region.completedCount === region.totalCount;
                return (
                  <div key={region.regionNo} className="game-card overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenRegion(isOpen ? -1 : region.regionNo)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 bg-[#f6faf4] px-5 py-4 text-left transition hover:bg-[#eef6eb]"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-black text-white ${
                            cleared ? "bg-[#16a34a]" : hasCurrent ? "bg-[#ca8a04]" : "bg-[#3d5c44]"
                          }`}
                        >
                          R{region.regionNo}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-black text-[#16331f]">{region.title}</h3>
                            {hasCurrent && (
                              <span className="rounded-full bg-[#fef9c3] px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-[#b45309]">
                                🎯 active
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#5c7863]">{region.subtitle}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="text-xs font-extrabold text-[#16331f]">
                            {region.completedCount}/{region.totalCount} cleared
                          </div>
                          <div className="mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-[#d9e6d3]">
                            <div
                              className="h-full rounded-full bg-[#16a34a]"
                              style={{ width: `${Math.round((region.completedCount / Math.max(1, region.totalCount)) * 100)}%` }}
                            />
                          </div>
                        </div>
                        <span className="text-sm font-black text-[#5c7863]">{isOpen ? "▲" : "▼"}</span>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="p-4 sm:p-6">
                        {region.nodes.map((node, idx) => (
                          <div key={node.set.id}>
                            <CampaignNodeRow
                              node={node}
                              track={trackKey}
                              gateHref={gateHref}
                              primaryBtn={primaryBtn}
                              passingPct={passingPct}
                              displayNo={isCSE ? mockSets.findIndex((m) => m.id === node.set.id) + 1 : undefined}
                              freePreview={!campaignUnlocked && node.set.set_no === 1}
                            />
                            {idx < region.nodes.length - 1 && (
                              <div className="ml-6 h-6 border-l-2 border-dashed border-[#16a34a]/40 pl-0">
                                <span className="ml-[-7px] block text-xs font-black text-[#16a34a]/60">▼</span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <BlueprintMocks
              mocks={mocks}
              samplers={samplers}
              subs={subs}
              isAdmin={Boolean(isAdmin)}
              gateHref={gateHref}
              primaryBtn={primaryBtn}
              track={trackKey}
            />
          )}

          {/* The timed full papers used to live only in Quick Arena. With that tab
              gone on LET they have to stay reachable from the map, or a student
              loses the four real-exam-shaped mocks entirely. */}
          {isLET && regions.length > 0 && mocks.length > 0 && (
            <div className="mt-10">
              <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#5c7863]">
                Full blueprint mocks (timed, {passingPct}% to pass)
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {mocks.map((e) => {
                  // Opens only when the pass covers every paper the mock draws
                  // from — a ₱299 subject pass opens that paper's mock alone.
                  const locked = !isAdmin && !canAccessExam(subs, e);
                  return (
                    <Link
                      key={e.id}
                      href={locked ? gateHref : `/exam/${e.id}`}
                      className="game-card game-card-interactive flex items-center justify-between gap-4 p-5"
                    >
                      <div>
                        <div className="font-black text-[#16331f]">
                          {locked ? "🔒 " : "⏱️ "}
                          {e.title}
                        </div>
                        <div className="mt-1 text-xs text-[#5c7863]">
                          {e.question_count} items · {e.duration_minutes} min · {e.passing_pct}% to pass
                        </div>
                      </div>
                      <span className={`${primaryBtn} shrink-0 px-4 py-2 text-xs`}>{locked ? "Locked" : "Start →"}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {isLET && regions.length > 0 && samplers.length > 0 && (
            <div className="mt-10">
              <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#5c7863]">
                🎁 Free sampler (no pass needed)
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {samplers.map((e) => (
                  <Link key={e.id} href={`/exam/${e.id}`} className="game-card game-card-interactive flex items-center justify-between gap-4 p-5">
                    <div>
                      <div className="font-black text-[#16331f]">🎁 {e.title}</div>
                      <div className="mt-1 text-xs text-[#5c7863]">{e.question_count} free items with instant explanations.</div>
                    </div>
                    <span className="btn-arcade-green px-4 py-2 text-xs">Play free →</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ============================== ARENA ============================== */}
      {/* LET never renders this: the drawer already carries Flashcards and Subject
          Drills for that exam, so the tab was a duplicate (see TABS). */}
      {isCSE && tab === "arena" && (
        <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="game-card mb-8 p-5 sm:p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-xl font-black text-[#16331f]">⚡ Round length</h2>
                <p className="text-xs text-[#5c7863]">Pick how many items per round, then launch from any subject below.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_COUNTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setQuickCount(n)}
                    aria-pressed={quickCount === n}
                    className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                      quickCount === n
                        ? "bg-[#16331f] text-white"
                        : "border border-[#d9e6d3] bg-white text-[#3d5c44] hover:border-[#d4af37]"
                    }`}
                  >
                    {n} items
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {subjects.map((s) => {
              const count = subjectItems(s.key);
              const isSpec = s.key === "Specialization";
              const needsMajor = isSpec && !major;
              // A complete package covers the whole level; a single-subject pass
              // covers just its paper. Anything narrower shows the price instead.
              // A Specialization pass buys ONE majorship, so the card is only
              // unlocked for the major this student actually paid for.
              const unlocked =
                isAdmin ||
                canAccess(subs, {
                  track: trackKey,
                  level: levelKey,
                  subject: s.key,
                  specialization: s.key === "Specialization" ? major || null : null,
                });
              return (
                <div key={s.key} className="game-card flex flex-col p-5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-3xl">{s.icon}</span>
                    <span className={`rounded-lg px-2.5 py-1 text-xs font-extrabold ${accentSoft} ${accentText}`}>
                      {needsMajor ? "pick major" : `${count.toLocaleString()} items`}
                    </span>
                  </div>
                  <h3 className="text-lg font-black text-[#16331f]">
                    {isSpec && major ? `${s.key} · ${major}` : s.key}
                  </h3>
                  <p className="mb-5 mt-1 flex-1 text-xs leading-relaxed text-[#5c7863]">{s.note}</p>

                  {needsMajor ? (
                    <p className="rounded-xl bg-[#fffbeb] p-3 text-center text-xs font-bold text-[#b45309]">
                      👆 Pick {majorRequired ? "your majorship" : "a majorship"} in the top bar first
                    </p>
                  ) : count === 0 ? (
                    <p className="rounded-xl bg-[#f6faf4] p-3 text-center text-xs font-bold text-[#94a896]">
                      Items still being uploaded
                    </p>
                  ) : !unlocked ? (
                    <Link
                      href={`/pricing?track=${trackKey}&level=${levelKey}${
                        s.key === "Specialization" && major ? `&major=${encodeURIComponent(major)}` : ""
                      }`}
                      className="btn-arcade-surface w-full py-2.5 text-xs"
                    >
                      🔒 Unlock {s.key === "Specialization" && major ? major : "this subject"} · ₱299
                    </Link>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <Link href={studyHref("drill", { subjects: s.key, count: String(quickCount) })} className="btn-arcade-green py-2.5 text-xs">
                        🎯 {quickCount} drill
                      </Link>
                      <Link
                        href={studyHref("flashcards", { subjects: s.key, count: String(quickCount) })}
                        className="btn-arcade-surface py-2.5 text-xs"
                      >
                        🃏 {quickCount} cards
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#5c7863]">Special modes</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Link
              href={subscribed ? studyHref("mistakes") : gateHref}
              className="game-card game-card-interactive flex items-start gap-4 p-5"
            >
              <span className="text-3xl">🔁</span>
              <div>
                <div className="font-black text-[#16331f]">Boss rematch: retry my mistakes</div>
                <p className="mt-1 text-xs text-[#5c7863]">
                  The exact items you got wrong. Get one right and it leaves the list.
                </p>
              </div>
            </Link>

            <Link
              href={`/leaderboard?track=${trackSlug}&period=weekly`}
              className="game-card game-card-interactive flex items-start gap-4 p-5"
            >
              <span className="text-3xl">🏆</span>
              <div>
                <div className="font-black text-[#16331f]">Leaderboard</div>
                <p className="mt-1 text-xs text-[#5c7863]">
                  {weeklyRank
                    ? `You are #${weeklyRank.rank} of ${weeklyRank.players} this week. Daily, weekly and all-time boards.`
                    : "Today, this week and all-time. Finish one drill and your name is on it."}
                </p>
              </div>
            </Link>

            <Link href={subscribed ? studyHref("drill") : gateHref} className="game-card game-card-interactive flex items-start gap-4 p-5">
              <span className="text-3xl">🛠️</span>
              <div>
                <div className="font-black text-[#16331f]">Custom drill builder</div>
                <p className="mt-1 text-xs text-[#5c7863]">
                  Mix subjects, filter by difficulty, or turn on the countdown timer.
                </p>
              </div>
            </Link>

            {samplers.slice(0, 1).map((e) => (
              <Link key={e.id} href={`/exam/${e.id}`} className="game-card game-card-interactive flex items-start gap-4 p-5">
                <span className="text-3xl">🎁</span>
                <div>
                  <div className="font-black text-[#16331f]">{e.title}</div>
                  <p className="mt-1 text-xs text-[#5c7863]">{e.question_count} free items with instant explanations.</p>
                </div>
              </Link>
            ))}
          </div>

          {mocks.length > 0 && (
            <div className="mt-10">
              <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#5c7863]">
                Full blueprint mocks (timed, {passingPct}% to pass)
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {mocks.map((e) => {
                  // Opens only when the pass covers every paper the mock draws
                  // from — a ₱299 subject pass opens that paper's mock alone.
                  const locked = !isAdmin && !canAccessExam(subs, e);
                  return (
                    <Link
                      key={e.id}
                      href={locked ? gateHref : `/exam/${e.id}`}
                      className="game-card game-card-interactive flex items-center justify-between gap-4 p-5"
                    >
                      <div>
                        <div className="font-black text-[#16331f]">
                          {locked ? "🔒 " : "⏱️ "}
                          {e.title}
                        </div>
                        <div className="mt-1 text-xs text-[#5c7863]">
                          {e.question_count} items · {e.duration_minutes} min · {e.passing_pct}% to pass
                        </div>
                      </div>
                      <span className={`${primaryBtn} shrink-0 px-4 py-2 text-xs`}>{locked ? "Locked" : "Start →"}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

    </div>
  );
}

/* ------------------------------------------------------------------ pieces */

function CampaignNodeRow({
  node,
  track,
  gateHref,
  primaryBtn,
  passingPct,
  displayNo,
  freePreview = false,
}: {
  node: CampaignNode;
  track: Track;
  gateHref: string;
  primaryBtn: string;
  passingPct: number;
  displayNo?: number;
  /** Set 1 while the map is locked: playable without a pass. */
  freePreview?: boolean;
}) {
  const { set: s, state, bestPct, attemptsCount, stars } = node;
  const isCurrent = state === "current";
  const isDone = state === "done";
  const isLocked = state === "locked";

  const examHref = isLocked ? gateHref : `/exam/set/${s.id}`;
  const practiceHref = isLocked ? gateHref : `/exam/set/${s.id}?mode=practice`;

  return (
    <div
      className={`flex flex-col justify-between gap-4 rounded-2xl border-2 p-4 sm:flex-row sm:items-center ${
        isCurrent
          ? "node-pulse-gold border-[#ca8a04] bg-[#fffdf2]"
          : isDone
            ? "border-[#86efac] bg-[#f0fdf4]"
            : "border-[#e2ece0] bg-white"
      }`}
    >
      <div className="flex items-start gap-3.5">
        <div
          className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl font-black ${
            isDone ? "bg-[#16a34a] text-white" : isCurrent ? "bg-[#ca8a04] text-white" : "bg-[#eef4ea] text-[#3d5c44]"
          }`}
        >
          <span className="text-base leading-none">{isDone ? "✅" : isCurrent ? "🎯" : isLocked ? "🔒" : "⚔️"}</span>
          <span className="mt-0.5 text-[10px]">#{displayNo ?? s.set_no}</span>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-black text-[#16331f]">Set {displayNo ?? s.set_no}</span>
            {freePreview && (
              <span className="rounded-full bg-[#fef9c3] px-2.5 py-0.5 text-[10px] font-black uppercase text-[#92400e]">
                🎁 free preview
              </span>
            )}
            {isCurrent && (
              <span className="rounded-full bg-[#ca8a04] px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                current mission
              </span>
            )}
            {isDone && (
              <span className="rounded-full bg-[#dcfce7] px-2.5 py-0.5 text-[10px] font-black uppercase text-[#166534]">
                cleared · {bestPct}%
              </span>
            )}
            {!isDone && bestPct !== null && (
              <span className="rounded-full bg-[#fef3c7] px-2.5 py-0.5 text-[10px] font-extrabold text-[#92400e]">
                best {bestPct}% · {attemptsCount}×
              </span>
            )}
            {bestPct !== null && (
              <span className="text-xs leading-none" aria-label={`${stars} of 3 stars`}>
                {[1, 2, 3].map((n) => (
                  <span key={n} className={n <= stars ? "text-[#eab308]" : "text-[#d9e6d3]"}>
                    ★
                  </span>
                ))}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#5c7863]">
            {s.live} live · 150 served · ⏱ {timedMinutes(150, track)} min · {passingPct}% to clear
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!isLocked && (
          <Link href={practiceHref} className="btn-arcade-surface px-3.5 py-2 text-xs" title="Untimed, with the answer and explanation after every item">
            💡 Practice
          </Link>
        )}
        <Link href={examHref} className={`${primaryBtn} px-4 py-2 text-xs`}>
          {isLocked ? "🔒 Unlock" : freePreview ? "🎁 Play free →" : isDone ? "Replay mock →" : "⏱️ Start timed mock →"}
        </Link>
      </div>
    </div>
  );
}

function BlueprintMocks({
  mocks,
  samplers,
  subs,
  isAdmin,
  gateHref,
  primaryBtn,
  track,
}: {
  mocks: Exam[];
  samplers: Exam[];
  subs: Subscription[];
  isAdmin: boolean;
  gateHref: string;
  primaryBtn: string;
  track: Track;
}) {
  if (mocks.length === 0 && samplers.length === 0) {
    return (
      <div className="game-card p-8 text-center">
        <div className="mb-2 text-4xl">🧠</div>
        <h3 className="mb-1 text-lg font-black text-[#16331f]">This campaign is still being built</h3>
        <p className="mx-auto mb-4 max-w-md text-sm text-[#5c7863]">
          The question bank for this paper is being uploaded. Sets and mocks appear here automatically as soon as
          they land — nothing to do on your side.
        </p>
        <Link href={shelfHref(track)} className="btn-arcade-surface px-5 py-2.5 text-sm">
          📖 Read the {track} notes while you wait
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {mocks.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {mocks.map((e, idx) => {
            const locked = !isAdmin && !canAccessExam(subs, e);
            return (
              <Link
                key={e.id}
                href={locked ? gateHref : `/exam/${e.id}`}
                className="game-card game-card-interactive flex items-center justify-between gap-4 p-5"
              >
                <div>
                  <div className="mb-1 inline-flex rounded-full bg-[#dcfce7] px-2.5 py-0.5 text-[11px] font-extrabold text-[#15803d]">
                    Stage {idx + 1} · boss mock
                  </div>
                  <div className="text-base font-black text-[#16331f]">
                    {locked ? "🔒 " : "⏱️ "}
                    {e.title}
                  </div>
                  <div className="mt-1 text-xs text-[#5c7863]">
                    {e.question_count} items · {e.duration_minutes} min · {e.passing_pct}% to pass
                  </div>
                </div>
                <span className={`${primaryBtn} shrink-0 px-4 py-2 text-xs`}>{locked ? "Locked" : "Battle →"}</span>
              </Link>
            );
          })}
        </div>
      )}

      {samplers.length > 0 && (
        <div>
          <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#5c7863]">
            🎁 Free tutorial stage (no subscription needed)
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {samplers.map((e) => (
              <Link key={e.id} href={`/exam/${e.id}`} className="game-card game-card-interactive flex items-center justify-between gap-4 p-5">
                <div>
                  <div className="font-black text-[#16331f]">🎁 {e.title}</div>
                  <div className="mt-1 text-xs text-[#5c7863]">{e.question_count} items · instant explanations</div>
                </div>
                <span className="btn-arcade-green px-4 py-2 text-xs">Play free →</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
