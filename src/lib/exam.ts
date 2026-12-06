import type { Level, Track } from "@/lib/types";

/**
 * Single source of truth for the exam vocabulary. Everything the student
 * chooses (level, subject, majorship) and everything the admin tags questions
 * with comes from here, so the bank and the UI can never drift apart.
 */

export interface LevelMeta {
  key: Level;
  label: string;
  short: string;
  blurb: string;
  facts: { items: string; time: string; passing: string };
  defaultSubjects: string[];
}

const SHARED_CSE = ["Verbal Ability", "Numerical Ability", "General Information"];

export const MATERIAL: Record<Track, LevelMeta[]> = {
  CSE: [
    {
      key: "professional",
      label: "CSE Professional",
      short: "Professional",
      blurb: "For 2nd level / technical and officer positions.",
      facts: { items: "170 items", time: "3 hrs 10 min", passing: "80%" },
      defaultSubjects: [...SHARED_CSE, "Analytical Ability"],
    },
    {
      key: "subprofessional",
      label: "CSE Sub-Professional",
      short: "Sub-Professional",
      blurb: "For 1st level / clerical and administrative positions.",
      facts: { items: "165 items", time: "2 hrs 40 min", passing: "80%" },
      defaultSubjects: [...SHARED_CSE, "Clerical Ability"],
    },
  ],
  LET: [
    {
      key: "elementary",
      label: "LET Elementary",
      short: "Elementary (Grades 1–6)",
      blurb: "BEEd: General Education 40% + Professional Education 60%. With specialization (BSNEd / BECEd): 20% + 40% + 40%.",
      facts: { items: "150 items per subtest", time: "3–3.5 hrs per subtest", passing: "75% average" },
      defaultSubjects: ["General Education", "Professional Education"],
    },
    {
      key: "secondary",
      label: "LET Secondary",
      short: "Secondary (JHS / SHS)",
      blurb: "General Education 20% + Professional Education 40% + your Specialization 40%.",
      facts: { items: "150 items per subtest", time: "3–3.5 hrs per subtest", passing: "75% average" },
      defaultSubjects: ["General Education", "Professional Education", "Specialization"],
    },
  ],
};

export interface SubjectMeta {
  key: string;
  icon: string;
  note: string;
  /** Which levels this subject belongs to. */
  levels: Level[] | "all";
}

export const SUBJECTS: Record<Track, SubjectMeta[]> = {
  CSE: [
    {
      key: "Verbal Ability",
      icon: "📖",
      note: "English + Filipino — vocabulary, grammar, reading comprehension. Biggest section.",
      levels: "all",
    },
    {
      key: "Numerical Ability",
      icon: "➗",
      note: "No calculator. Fractions, percentages, ratios, word problems, data.",
      levels: "all",
    },
    {
      key: "Analytical Ability",
      icon: "🧩",
      note: "Word analogy, symbolic logic, assumptions, data interpretation. Professional only.",
      levels: ["professional"],
    },
    {
      key: "Clerical Ability",
      icon: "🗂️",
      note: "Filing and spelling speed. Sub-Professional only — and it decides most results.",
      levels: ["subprofessional"],
    },
    {
      key: "General Information",
      icon: "⚖️",
      note: "1987 Constitution, RA 6713, environment, peace and human rights.",
      levels: "all",
    },
  ],
  LET: [
    {
      key: "General Education",
      icon: "🎓",
      note: "English, Filipino, Math, Science, Social Studies, IT.",
      levels: "all",
    },
    {
      key: "Professional Education",
      icon: "🧑‍🏫",
      note: "Teaching principles, child development, assessment, Code of Ethics. The biggest chunk.",
      levels: "all",
    },
    {
      key: "Specialization",
      icon: "📚",
      note: "Your declared major. Secondary takers always have it; elementary only with specialization (BSNEd / BECEd).",
      levels: ["secondary", "elementary"],
    },
  ],
};

/**
 * LET majors, by level.
 *
 * Per the PRC-CHED JMC (in force from the September 2025 LEPT):
 *  - BEEd graduates sit Gen Ed + Prof Ed only, no specialization.
 *  - BSNEd and BECEd graduates sit Gen Ed + Prof Ed + their specialization, so
 *    Special Needs Education and Early Childhood Education exist at ELEMENTARY.
 *  - Secondary: English, Filipino, Mathematics, Science, Social Science, Values,
 *    TLE, Physical Education, Culture and Arts Education (the last two replaced the
 *    old MAPEH split), plus the two elementary papers.
 *
 * Araling Panlipunan is NOT a separate major here: the Social Science paper is the
 * AP paper, and the SOC SCI source sets are what fill it. Mother Tongue is not
 * offered as a majorship either. Old AP / MT input still snaps onto Social Science
 * (see SPECIALIZATION_ALIASES) so a pasted tag never lands on a dead name.
 */
export const ELEMENTARY_SPECIALIZATIONS = ["Special Needs Education", "Early Childhood Education"];

/**
 * Secondary LET majors (the Specialization subtest you filed for).
 *
 * Only the nine secondary papers sit here. Special Needs Education and Early
 * Childhood Education are BSNEd / BECEd papers — they are sat at ELEMENTARY, so
 * listing them here would hand a secondary taker a majorship that is not on
 * their exam (the owner pulled them out of the secondary picker for that
 * reason). They still live in SPECIALIZATIONS so the admin bank and the
 * normaliser keep accepting the tag.
 */
export const SECONDARY_SPECIALIZATIONS = [
  "English",
  "Filipino",
  "Mathematics",
  "Science",
  "Social Science",
  "Physical Education",
  "Culture and Arts Education",
  "TLE",
  "Values Education",
];

/** Every majorship the bank can hold — secondary papers first, then the two elementary ones. */
export const SPECIALIZATIONS = [...SECONDARY_SPECIALIZATIONS, ...ELEMENTARY_SPECIALIZATIONS];

/** Every major offered at a level — secondary has the nine papers, elementary the two. */
export function specializationsFor(level: string | null | undefined): string[] {
  if (level === "elementary") return ELEMENTARY_SPECIALIZATIONS;
  if (level === "secondary") return SECONDARY_SPECIALIZATIONS;
  return SPECIALIZATIONS;
}

/**
 * Snap a typed or pasted majorship onto one of the official SPECIALIZATIONS.
 *
 * Students' drills filter with an EXACT match (`q.specialization = v.specialization`),
 * so a question tagged "Math" instead of "Mathematics" is never shown to anyone and
 * nothing reports it. Always run user/import input through this before saving.
 * Returns null when the value is empty or unrecognised — callers should warn on the
 * unrecognised case rather than store a name the bank will never match.
 */
const SPECIALIZATION_ALIASES: Record<string, string> = {
  math: "Mathematics",
  maths: "Mathematics",
  mathematics: "Mathematics",
  eng: "English",
  english: "English",
  fil: "Filipino",
  filipino: "Filipino",
  sci: "Science",
  science: "Science",
  "social studies": "Social Science",
  socialstudies: "Social Science",
  "social science": "Social Science",
  socialscience: "Social Science",
  soscs: "Social Science",
  socsci: "Social Science",
  "soc sci": "Social Science",
  "soc. sci": "Social Science",
  ap: "Social Science",
  "araling panlipunan": "Social Science",
  aralingpanlipunan: "Social Science",
  araling: "Social Science",
  mapeh: "Physical Education",
  pe: "Physical Education",
  "physical education": "Physical Education",
  physicaleducation: "Physical Education",
  bped: "Physical Education",
  cae: "Culture and Arts Education",
  "culture and arts education": "Culture and Arts Education",
  cultureandarts: "Culture and Arts Education",
  bcaed: "Culture and Arts Education",
  tle: "TLE",
  "values education": "Values Education",
  values: "Values Education",
  esp: "Values Education",
  // Elementary specializations (BSNEd / BECEd). "BEED" is the plain BEEd degree,
  // which has no specialization paper — the BEED folder holds the BECEd items, so
  // that name maps onto Early Childhood Education.
  beed: "Early Childhood Education",
  beced: "Early Childhood Education",
  ece: "Early Childhood Education",
  "early childhood education": "Early Childhood Education",
  earlychildhoodeducation: "Early Childhood Education",
  sned: "Special Needs Education",
  sne: "Special Needs Education",
  sped: "Special Needs Education",
  "special needs education": "Special Needs Education",
  specialneedseducation: "Special Needs Education",
};

export function normalizeSpecialization(v: string | null | undefined): string | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  const exact = SPECIALIZATIONS.find((s) => s.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;
  return SPECIALIZATION_ALIASES[raw.toLowerCase().replace(/\.$/, "").replace(/[-\s]+/g, " ")] ?? null;
}

export function levelsFor(track: Track): LevelMeta[] {
  return MATERIAL[track];
}

export function levelMeta(track: Track, level: Level | string | null | undefined): LevelMeta | null {
  if (!level) return null;
  return MATERIAL[track].find((l) => l.key === level) ?? null;
}

export function levelLabel(track: Track, level: Level | string | null | undefined): string {
  if (!level || level === "both") return track === "CSE" ? "CSE (both levels)" : "LET (both levels)";
  return levelMeta(track, level)?.label ?? String(level);
}

export function levelShort(track: Track, level: Level | string | null | undefined): string {
  if (!level || level === "both") return "Both levels";
  return levelMeta(track, level)?.short ?? String(level);
}

export function subjectsFor(track: Track, level: Level | string | null | undefined): SubjectMeta[] {
  const list = SUBJECTS[track];
  if (!level || level === "both") return list;
  return list.filter((s) => s.levels === "all" || s.levels.includes(level as Level));
}

export function subjectIcon(track: Track, subject: string | null | undefined): string {
  if (!subject) return "📝";
  return SUBJECTS[track].find((s) => s.key === subject)?.icon ?? "📝";
}

/** Minutes allowed for a student-built timed paper (real CSE ≈ 1.1 min/item). */
export function timedMinutes(count: number, track: Track): number {
  const perItem = track === "CSE" ? 1.12 : 1.3;
  return Math.max(5, Math.round(count * perItem));
}

/** Passing mark: CSE needs 80%, LET needs a 75% average (no subtest under 50%). */
export function passingPctFor(track: Track): number {
  return track === "CSE" ? 80 : 75;
}

export const STUDY_MODES = [
  {
    id: "mock",
    icon: "⏱️",
    title: "Full Mock Exam",
    short: "Timed, like the real thing",
    note: "One sitting, real time limit, no peeking at answers. You get your score and a full answer review at the end.",
  },
  {
    id: "drill",
    icon: "🎯",
    title: "Subject Drill",
    short: "Pick a subject, get instant explanations",
    note: "Choose one subject (or a few) and how many items. Every answer is explained right away.",
  },
  {
    id: "flashcards",
    icon: "🃏",
    title: "Flashcards",
    short: "Flip, answer, repeat the ones you miss",
    note: "Read the question, think, flip the card. Mark it 'I know this' or 'I don't know' — the ones you miss come back at the end.",
  },
  {
    id: "mistakes",
    icon: "🔁",
    title: "Retry My Mistakes",
    short: "Only the items you got wrong",
    note: "Builds a drill from the questions you keep missing. This is the fastest way to gain points.",
  },
] as const;

export type StudyModeId = (typeof STUDY_MODES)[number]["id"];
