import type { Subscription, Track } from "./types";

/** What the user is asking about: a track, and maybe a level and a subject. */
export interface AccessTarget {
  track: Track;
  level?: string | null;
  subject?: string | null;
  /** A Specialization pass names one majorship; null means "any major". */
  specialization?: string | null;
}

function liveSubs(subs: Subscription[]): Subscription[] {
  const now = Date.now();
  return subs.filter((s) => s.status === "active" && new Date(s.expires_at).getTime() > now);
}

/**
 * Mirrors public.user_can_access() in supabase/plans-v2.sql — keep the two in
 * step, or the UI will offer a subject the database refuses to serve.
 *
 *   track pass   -> everything in the track
 *   level pass   -> that level plus the shared papers (level = 'both')
 *   subject pass -> that one subject, and for Specialization only that major
 */
export function canAccess(subs: Subscription[], target: AccessTarget): boolean {
  return liveSubs(subs).some(
    (s) =>
      s.track === target.track &&
      ((s.scope ?? "track") === "track" ||
        ((s.scope === "level" &&
          (!target.level || target.level === "both" || s.level === target.level)) ||
          (s.scope === "subject" &&
            Boolean(target.subject) &&
            s.subject === target.subject &&
            (!s.specialization ||
              !target.specialization ||
              s.specialization === target.specialization))))
  );
}

/**
 * A timed mock / exam row holds one or more papers. It opens only when EVERY
 * paper it draws from is owned — a ₱299 Gen Ed pass must not sit a mixed
 * Gen Ed + Prof Ed paper, and an English pass must not sit the Gen Ed mock.
 *
 * A row with no `subjects` draws from the whole track, so it needs track-level
 * access (only the ₱499 CSE pass and the LET level passes offer that).
 * Free samplers are open to everyone, signed in or not.
 */
export function canAccessExam(
  subs: Subscription[],
  exam: {
    track: Track;
    level: string | null;
    subjects?: string[] | null;
    specialization?: string | null;
    is_free_preview?: boolean;
  }
): boolean {
  if (exam.is_free_preview) return true;
  const papers: (string | null)[] =
    exam.subjects && exam.subjects.length > 0 ? exam.subjects : [null];
  return papers.every((subject) =>
    canAccess(subs, {
      track: exam.track,
      level: exam.level,
      subject,
      specialization: exam.specialization ?? null,
    })
  );
}

/** The latest expiry among the passes that cover this target, for "unlocked until". */
export function accessUntil(subs: Subscription[], target: AccessTarget): string | null {
  const matches = liveSubs(subs).filter(
    (s) =>
      s.track === target.track &&
      ((s.scope ?? "track") === "track" ||
        (s.scope === "level" && (!target.level || target.level === "both" || s.level === target.level)) ||
        (s.scope === "subject" &&
          Boolean(target.subject) &&
          s.subject === target.subject &&
          (!s.specialization ||
            !target.specialization ||
            s.specialization === target.specialization)))
  );
  if (!matches.length) return null;
  return matches.reduce((a, b) => (new Date(a.expires_at) > new Date(b.expires_at) ? a : b)).expires_at;
}

