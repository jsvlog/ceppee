import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAdminClient } from "@/lib/supabase/admin";
import { getUserContext } from "@/lib/queries";
import AdminClient from "./AdminClient";
import type {
  PaymentRequest,
  Subscription,
  Topic,
  Exam,
  ExamWithCount,
  Question,
  SiteSettings,
  Testimonial,
  Coach,
  OnlinePayment,
  StudyRoom,
} from "@/lib/types";

export const metadata: Metadata = { title: "Admin" };
export const dynamic = "force-dynamic";

export interface AdminProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  is_admin: boolean;
  user_label?: string | null;
  user_badge_color?: string | null;
  created_at: string;
}

export interface LessonMeta {
  id: string;
  topic_id: string;
  title: string;
  order_index: number;
  is_published: boolean;
  is_free: boolean;
}

export default async function AdminPage() {
  const { user, isAdmin } = await getUserContext();
  if (!user) redirect("/login?next=/admin");
  if (!isAdmin) redirect("/dashboard");

  const admin = getAdminClient();

  const [
    { data: stats },
    { data: payments },
    { data: subs },
    { data: profiles },
    { data: topics },
    { data: lessons },
    { data: exams },
    { data: settings },
    { data: testimonials },
    { data: coaches },
    { data: onlinePayments },
    { data: studyRooms },
  ] = await Promise.all([
    admin.rpc("admin_stats"),
    admin
      .from("payment_requests")
      .select("*, profile:profiles(email, full_name)")
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("subscriptions")
      .select("*, profile:profiles(email, full_name)")
      .order("created_at", { ascending: false })
      .limit(500),
    admin.from("profiles").select("*").order("created_at", { ascending: false }).limit(500),
    admin.from("topics").select("*").order("track").order("order_index"),
    admin
      .from("lessons")
      .select("id, topic_id, title, order_index, is_published, is_free")
      .order("topic_id")
      .order("order_index"),
    admin
      .from("exams")
      .select("*, exam_questions(count)")
      .order("track")
      .order("title"),
    admin.from("site_settings").select("*"),
    admin
      .from("testimonials")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false }),
    admin
      .from("coaches")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    // No profiles(...) embed here: payments.user_id references auth.users, so
    // PostgREST has no relationship to profiles and the join 400s into an empty
    // list. Attach the profile from the profiles query below instead.
    admin
      .from("payments")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("study_rooms")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  const profileById = new Map(
    ((profiles as AdminProfile[]) || []).map((p) => [p.id, { email: p.email, full_name: p.full_name }])
  );
  const onlineWithProfile = ((onlinePayments as unknown as OnlinePayment[]) || []).map((p) => ({
    ...p,
    profile: profileById.get(p.user_id) ?? null,
  }));

  // Receipts live in a PRIVATE bucket, so the admin panel shows a one-hour
  // signed link instead of a public URL. EVERY manual order with a receipt gets
  // one: the pending queue shows it before approving, and the Receipts tab uses
  // the same links to compare (and fingerprint) older orders.
  const receiptPaths = onlineWithProfile
    .filter((p) => p.provider === "manual" && p.proof_path)
    .map((p) => p.proof_path as string);
  const proofUrls: Record<string, string> = {};
  if (receiptPaths.length > 0) {
    const { data: signed } = await admin.storage.from("payment-proofs").createSignedUrls(receiptPaths, 3600);
    for (const row of signed ?? []) {
      if (row.path && row.signedUrl) proofUrls[row.path] = row.signedUrl;
    }
  }

  return (
    <AdminClient
      stats={(stats as unknown as Record<string, number>) || {}}
      payments={(payments as unknown as (PaymentRequest & { profile?: { email: string; full_name: string } })[]) || []}
      subs={(subs as unknown as (Subscription & { profile?: { email: string; full_name: string } })[]) || []}
      profiles={(profiles as AdminProfile[]) || []}
      topics={(topics as Topic[]) || []}
      lessons={(lessons as LessonMeta[]) || []}
      exams={(exams as unknown as (ExamWithCount & { exam_questions?: { count: number }[] })[]) || []}
      settings={(settings as SiteSettings[]) || []}
      testimonials={(testimonials as Testimonial[]) || []}
      coaches={(coaches as Coach[]) || []}
      onlinePayments={onlineWithProfile}
      proofUrls={proofUrls}
      studyRooms={(studyRooms as StudyRoom[]) || []}
    />
  );
}
