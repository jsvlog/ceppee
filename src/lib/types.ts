export type Track = "CSE" | "LET";

/** CSE: professional | subprofessional. LET: elementary | secondary. "both" = shared. */
export type Level = "both" | "professional" | "subprofessional" | "elementary" | "secondary";

export type TxStatus = "pending" | "approved" | "rejected";
export type SubStatus = "active" | "expired" | "revoked";

export interface Profile {
  id: string;
  email?: string;
  full_name: string | null;
  is_admin: boolean;
  user_label?: string | null;
  user_badge_color?: string | null;
  avatar_url?: string | null;
  theme?: "light" | "dark" | null;
  created_at?: string;
}

export type StudyRoomCategory = "general" | "subject" | "major" | "exam";

export interface StudyRoom {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  track: "CSE" | "LET" | "BOTH";
  category: StudyRoomCategory;
  subject: string | null;
  specialization: string | null;
  icon: string;
  sort_order: number;
  is_active: boolean;
  /** Seconds a student must wait between their own messages here. 0 = off. */
  cooldown_seconds?: number;
  created_at?: string;
}

/** A student an admin silenced — in one room (room_id) or in every room (null). */
export interface StudyRoomMute {
  id: string;
  user_id: string;
  room_id: string | null;
  /** null = until an admin unmutes them. */
  muted_until: string | null;
  reason: string | null;
  created_at: string;
  display_name?: string | null;
  room_title?: string | null;
}

/** What `study_room_post_check()` says about the caller and this room. */
export interface StudyRoomPostStatus {
  ok: boolean;
  code?: "unauthenticated" | "room_missing" | "muted" | "cooldown";
  /** Seconds still to wait on a cooldown. */
  retry_after?: number;
  cooldown_seconds?: number;
  muted_until?: string | null;
  reason?: string | null;
  admin?: boolean;
}

export interface StudyRoomMessage {
  id: string;
  room_id: string;
  user_id: string;
  body: string;
  created_at: string;
  display_name: string;
  is_admin: boolean;
  user_label: string | null;
  user_badge_color: string | null;
  avatar_url: string | null;
  is_me: boolean;
}

export interface RecentStudyChat {
  id: string;
  room_id: string;
  room_slug: string;
  room_title: string;
  user_id: string;
  body: string;
  created_at: string;
  display_name: string;
  is_admin: boolean;
  user_label: string | null;
  user_badge_color: string | null;
}

export interface PaymentRequest {
  id: string;
  user_id: string;
  track: Track;
  amount: number;
  payment_method: string;
  reference_number: string | null;
  receipt_url: string | null;
  status: TxStatus;
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  user_email?: string;
  user_name?: string;
}

/** How wide a purchase is: the whole track, one level, or one subject. */
export type SubScope = "track" | "level" | "subject";

export interface Subscription {
  id: string;
  user_id: string;
  track: Track;
  status: SubStatus;
  started_at: string;
  expires_at: string;
  payment_request_id: string | null;
  /** Defaults to 'track' — everything sold before plans v2 was a whole-track pass. */
  scope: SubScope;
  level: "elementary" | "secondary" | null;
  subject: string | null;
  /** A Specialization pass names one majorship (plans v3). */
  specialization: string | null;
}

export interface Exam {
  id: string;
  track: Track;
  title: string;
  description: string | null;
  mode: "mock" | "practice";
  topic: string | null;
  /** Which paper this is for (professional / subprofessional / elementary / secondary / both). */
  level: Level;
  /** LET majorship for a specialization paper. */
  specialization: string | null;
  /** Subjects this paper draws from (null = the whole bank of the track). */
  subjects: string[] | null;
  /** How many items to draw. 0 = use the pinned questions instead. */
  question_count: number;
  duration_minutes: number;
  passing_pct: number;
  difficulty: number;
  order_index?: number;
  is_free_preview: boolean;
  is_active: boolean;
  created_at?: string;
}

/** A question as the student sees it while a TIMED paper is running — no answer key. */
export interface BankQuestion {
  id: string;
  order_index: number;
  question_text: string;
  choice_a: string;
  choice_b: string;
  choice_c: string;
  choice_d: string;
  /** CSE items are five-option; LET items leave this null. */
  choice_e?: string | null;
  /** Figure items (CSE abstract reasoning) carry their picture here. */
  image_url?: string | null;
  image_alt?: string | null;
  subject: string | null;
  subtopic: string | null;
}

/** Practice/flashcard question — the key is included because feedback is instant. */
export interface PracticeQuestion {
  id: string;
  question_text: string;
  choice_a: string;
  choice_b: string;
  choice_c: string;
  choice_d: string;
  choice_e?: string | null;
  image_url?: string | null;
  image_alt?: string | null;
  correct_choice: "A" | "B" | "C" | "D" | "E";
  explanation: string | null;
  subject: string | null;
  subtopic: string | null;
}

/** Returned by grade_attempt() after a timed paper is submitted. */
export interface GradedAnswer {
  question_id: string;
  chosen: string | null;
  correct_choice: "A" | "B" | "C" | "D" | "E";
  explanation: string | null;
  ok: boolean;
  subject: string | null;
  subtopic: string | null;
  question_text: string;
  choice_a: string;
  choice_b: string;
  choice_c: string;
  choice_d: string;
  choice_e?: string | null;
  image_url?: string | null;
  image_alt?: string | null;
}

export interface BankStat {
  track: Track;
  subject: string | null;
  level: Level;
  total: number;
  accessible: number;
}

/**
 * One set in the set picker (supabase/set-catalog.sql). `live` is what the set
 * really holds today; when it is under 150 the paper still serves 150 — the
 * difference is drawn from other sets of the same subject, which is why the
 * picker shows `missing` instead of pretending every set is complete.
 */
export interface SetCatalogRow {
  id: string;
  track: Track;
  subject: string | null;
  specialization: string | null;
  level: Level;
  set_no: number;
  title: string;
  target: number;
  live: number;
  missing: number;
  easy: number;
  medium_hard: number;
  extremely_hard: number;
  pedagogical: number;
  shape_easy: number;
  shape_medium_hard: number;
  shape_extremely_hard: number;
  shape_pedagogical: number;
}

export interface SubjectProgress {
  subject: string;
  answered: number;
  correct: number;
  pct: number;
}

/** Admin view of a bank question: the prompt plus its tags and answer key. */
export interface Question extends BankQuestion {
  exam_id: string | null;
  track?: Track;
  level?: Level;
  specialization?: string | null;
  difficulty?: number;
  is_free?: boolean;
  is_active?: boolean;
  source?: string | null;
  created_at?: string;
  correct_choice?: "A" | "B" | "C" | "D";
  explanation?: string | null;
}

export interface Topic {
  id: string;
  track: Track;
  title: string;
  description: string | null;
  order_index: number;
  is_published: boolean;
}

export interface Lesson {
  id: string;
  topic_id: string;
  title: string;
  content: string;
  video_url: string | null;
  order_index: number;
  is_published: boolean;
  is_free: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SiteSettings {
  key: string;
  value: string;
  updated_at?: string;
}

export interface Testimonial {
  id: string;
  name: string;
  track: Track;
  role: string | null;
  quote: string;
  rating: number;
  photo_url: string | null;
  is_published: boolean;
  sort_order: number;
  created_at?: string;
}

export type CoachTrack = "CSE" | "LET" | "BOTH";

export interface Coach {
  id: string;
  name: string;
  title: string | null;
  /** Comma separated list, e.g. "Math, English, Filipino" */
  subjects: string | null;
  bio: string | null;
  photo_url: string | null;
  facebook_url: string | null;
  track: CoachTrack;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
}

export interface ExamAttempt {
  id: string;
  user_id: string;
  exam_id: string | null;
  kind: "exam" | "drill" | "flashcards";
  label: string | null;
  track: Track | null;
  level: Level | null;
  score: number;
  total: number;
  duration_used_seconds: number;
  answers: Record<string, string>;
  completed_at: string;
}

export interface ExamWithCount extends Exam {
  /** Only present on legacy queries that joined exam_questions(count). */
  pinned_count?: number;
  exam_questions?: { count: number }[];
}

/** One row of leaderboard() / leaderboard_me() — XP is computed server-side. */
export interface LeaderboardRow {
  rank: number;
  user_id: string;
  display_name: string;
  xp: number;
  level: number;
  papers: number;
  items: number;
  is_me: boolean;
}

/** leaderboard_me() repeats the board meta on every row. */
export interface LeaderboardAround extends LeaderboardRow {
  players: number;
  resets_at: string | null;
}

/** The three leaderboard windows the SQL function accepts. */
export type LeaderboardPeriod = "daily" | "weekly" | "all";

/** A PayMongo order row (`payments`), as the admin list shows it. */
export interface OnlinePayment {
  id: string;
  user_id: string;
  track: Track;
  plan: "monthly" | "season" | "subject" | "beed" | "bsed" | "csec";
  scope: SubScope | null;
  level: "elementary" | "secondary" | null;
  subject: string | null;
  /** The majorship, when the subject is "Specialization". */
  specialization?: string | null;
  amount: number;
  currency: string;
  status: "pending" | "paid" | "failed" | "cancelled";
  provider: string;
  payment_method: string | null;
  checkout_id: string | null;
  days_granted: number | null;
  granted_expires_at: string | null;
  failure_note: string | null;
  created_at: string;
  paid_at: string | null;
  /** Manual (GCash / bank) orders only. */
  provider_ref?: string | null;
  /** Receipt fingerprints (src/lib/receipt.ts) — the same image filed twice. */
  proof_sha256?: string | null;
  proof_phash?: string | null;
  proof_scanned_at?: string | null;
  reference_number?: string | null;
  proof_path?: string | null;
  payer_name?: string | null;
  payer_contact?: string | null;
  customer_note?: string | null;
  reviewed_at?: string | null;
  raw?: Record<string, unknown> | null;
  profile?: { email: string | null; full_name: string | null } | null;
}
