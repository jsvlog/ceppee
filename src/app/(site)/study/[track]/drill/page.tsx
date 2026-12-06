import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserContext, hasActiveSub, getBankStats, getBankMajors } from "@/lib/queries";
import { canAccess } from "@/lib/access";
import { levelLabel, subjectsFor, passingPctFor, timedMinutes, specializationsFor } from "@/lib/exam";
import { parseStudyParams } from "@/lib/study";
import StudyRunner from "@/components/study/StudyRunner";
import DrillSetup from "@/components/study/DrillSetup";
import { LockedCard, EmptyBank, RunnerShell } from "@/components/study/States";
import type { BankQuestion, PracticeQuestion, Track } from "@/lib/types";

export const dynamic = "force-dynamic";

const TRACKS: Record<string, Track> = { cse: "CSE", let: "LET" };

export async function generateMetadata({ params }: { params: Promise<{ track: string }> }): Promise<Metadata> {
  const { track } = await params;
  return { title: TRACKS[track] ? `${TRACKS[track]} Drill` : "Drill" };
}

export default async function DrillPage({
  params,
  searchParams,
}: {
  params: Promise<{ track: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { track } = await params;
  const sp = await searchParams;
  const trackKey = TRACKS[track];
  if (!trackKey) notFound();

  const p = parseStudyParams(trackKey, sp);
  // Which exam is on screen, for the LET/CSE switch above the page.
  const exam = { track: trackKey, page: "drill" as const, level: p.level, major: p.major };
  const backHref = `/review/${track}?level=${p.level}${p.major ? `&major=${encodeURIComponent(p.major)}` : ""}`;

  // Identity and bank stats in one wave instead of two serial round-trips.
  const [userCtx, stats, majorRows] = await Promise.all([
    getUserContext(),
    getBankStats(trackKey),
    trackKey === "LET"
      ? getBankMajors(trackKey)
      : Promise.resolve([] as { level: string; specialization: string; total: number }[]),
  ]);
  const { user, subs, isAdmin } = userCtx;

  if (!user) redirect(`/login?next=${encodeURIComponent(backHref)}`);

  const subscribed = isAdmin || hasActiveSub(subs, trackKey);

  // A ₱299 pass can name ONE majorship, so the picker lists only the majors this
  // student holds. A Math-only pass must not be offered English.
  const allowedMajors = (trackKey === "LET" ? specializationsFor(p.level) : []).filter(
    (m) => isAdmin || canAccess(subs, { track: trackKey, level: p.level, subject: "Specialization", specialization: m })
  );
  const majorOptions = allowedMajors.map((m) => ({
    key: m,
    count: majorRows
      .filter((r) => r.specialization === m && (r.level === "both" || r.level === p.level))
      .reduce((sum, r) => sum + Number(r.total), 0),
  }));

  // A ₱299 subject pass only covers its own paper, so anything narrower than
  // the URL asks for is dropped instead of drawn from a paper nobody bought.
  // The Specialization paper is per-major: it needs a majorship before it can draw.
  const allowedSubjects = p.subjects.filter((k) =>
    k === "Specialization"
      ? Boolean(p.major) && allowedMajors.includes(p.major as string)
      : isAdmin || canAccess(subs, { track: trackKey, level: p.level, subject: k })
  );
  const needsMajor = p.subjects.includes("Specialization") && !p.major;

  const subjectsMeta = subjectsFor(trackKey, p.level).map((s) => ({
    key: s.key,
    icon: s.icon,
    note: s.note,
    count:
      s.key === "Specialization"
        ? majorOptions.reduce((sum, m) => sum + m.count, 0)
        : stats
            .filter((b) => (p.level === "both" || b.level === "both" || b.level === p.level) && b.subject === s.key)
            .reduce((sum, b) => sum + Number(b.accessible ?? 0), 0),
  }));

  const subjectName = (k: string) => (k === "Specialization" && p.major ? `Specialization · ${p.major}` : k);

  // No sections chosen yet -> build your drill
  if (p.subjects.length === 0) {
    return (
      <RunnerShell exam={exam}>
        <DrillSetup
          mode="drill"
          track={trackKey}
          level={p.level}
          major={p.major}
          subjects={subjectsMeta}
          majors={majorOptions}
          basePath={`/study/${track}/drill`}
        />
      </RunnerShell>
    );
  }

  if (!subscribed) {
    return (
      <RunnerShell exam={exam}>
        <LockedCard
          title="Drills are for subscribers 🔒"
          msg={`A pass starts at ₱299 for one subject, or a complete package — one payment, until exam day.`}
          backHref={backHref}
          backLabel="Back to reviewer"
          loginHref={`/pricing?track=${trackKey}&level=${p.level}`}
        />
      </RunnerShell>
    );
  }

  // The URL asked for the Specialization paper without a majorship: show the
  // builder again with that paper ticked and the picker open, instead of drawing
  // every major's items into one drill.
  if (needsMajor) {
    return (
      <RunnerShell exam={exam}>
        <DrillSetup
          mode="drill"
          track={trackKey}
          level={p.level}
          major={null}
          subjects={subjectsMeta}
          majors={majorOptions}
          initialSubjects={p.subjects}
          notice="Pick your majorship to open the Specialization paper — each major is its own subtest."
          basePath={`/study/${track}/drill`}
        />
      </RunnerShell>
    );
  }

  if (allowedSubjects.length === 0) {
    return (
      <RunnerShell exam={exam}>
        <LockedCard
          title="That paper is not in your pass 🔒"
          msg={`Your pass does not cover ${p.subjects.join(", ")}. Unlock a single subject for ₱299 until exam day, or take the complete package.`}
          backHref={backHref}
          backLabel="Back to reviewer"
          loginHref={`/pricing?track=${trackKey}&level=${p.level}`}
        />
      </RunnerShell>
    );
  }

  const supabase = await createClient();
  const rpcArgs = {
    p_track: trackKey,
    p_level: p.level,
    p_subjects: allowedSubjects,
    p_specialization: p.major,
    p_limit: p.count,
    p_difficulty: p.difficulty,
  };

  let questions: (BankQuestion | PracticeQuestion)[] = [];
  if (p.timed) {
    const { data, error } = await supabase.rpc("start_timed_drill", rpcArgs);
    if (error) console.error("start_timed_drill", error.message);
    questions = (data as BankQuestion[]) ?? [];
  } else {
    const { data, error } = await supabase.rpc("draw_drill", rpcArgs);
    if (error) console.error("draw_drill", error.message);
    questions = (data as PracticeQuestion[]) ?? [];
  }

  if (questions.length === 0) {
    return (
      <RunnerShell exam={exam}>
        <EmptyBank what="questions for this selection" backHref={backHref} backLabel="Back to reviewer" />
      </RunnerShell>
    );
  }

  const minutes = p.timed ? timedMinutes(questions.length, trackKey) : 0;

  return (
    <RunnerShell exam={exam}>
      <StudyRunner
        kind={p.timed ? "mock" : "drill"}
        attemptKind="drill"
        track={trackKey}
        level={p.level}
        title={p.timed ? `⏱️ ${p.label}` : `🎯 ${p.subjects.map(subjectName).join(" + ")} Drill`}
        subtitle={levelLabel(trackKey, p.level)}
        description={
          p.timed
            ? `${questions.length} items · ${minutes} minutes — no answers until you submit.`
            : `Instant explanations after every item, plus a section-by-section breakdown at the end.`
        }
        backHref={backHref}
        backLabel="Back to reviewer"
        label={p.label}
        passingPct={passingPctFor(trackKey)}
        questions={questions}
        durationMinutes={p.timed ? minutes : undefined}
      />
    </RunnerShell>
  );
}
