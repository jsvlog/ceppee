import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserContext } from "@/lib/queries";
import AccountClient from "./AccountClient";

export const metadata: Metadata = { title: "My account" };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const { user, profile } = await getUserContext();
  if (!user) redirect("/login?next=/account");

  // getUserContext only carries what the shell needs; the account page also wants
  // the picture, which it reads straight from the profile row.
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("avatar_url").eq("id", user.id).maybeSingle();

  return (
    <AccountClient
      userId={user.id}
      email={user.email ?? ""}
      fullName={profile?.full_name ?? ""}
      avatarUrl={(data?.avatar_url as string | null | undefined) ?? null}
    />
  );
}
