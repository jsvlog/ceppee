import { createClient } from "@/lib/supabase/server";

/**
 * Where a student sends a manual payment. Everything here is editable in
 * Admin → Settings (the same GCash / bank fields the old flow used), so the
 * owner can change an account number without a deploy.
 */
export interface PaymentInstructions {
  gcashName: string;
  gcashNumber: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  /** Optional GCash / bank QR image URL. */
  qrUrl: string | null;
  /** Free-text line shown above the form. */
  note: string;
  /** True when GCash / bank details have never really been filled in. */
  missing: boolean;
}

const KEYS = [
  "gcash_name",
  "gcash_number",
  "bank_name",
  "bank_account_name",
  "bank_account_number",
  "pay_qr_url",
  "payment_instructions",
] as const;

const PLACEHOLDERS = new Set(["0917 000 0000", "0000-0000-00", "J. Santos"]);

export async function getPaymentInstructions(): Promise<PaymentInstructions> {
  const supabase = await createClient();
  const { data } = await supabase.from("site_settings").select("key, value").in("key", KEYS as unknown as string[]);
  const map = new Map((data ?? []).map((r) => [String(r.key), String(r.value ?? "")]));

  const value = (k: string) => (map.get(k) ?? "").trim();
  const gcashNumber = value("gcash_number");
  const bankAccountNumber = value("bank_account_number");

  return {
    gcashName: value("gcash_name"),
    gcashNumber,
    bankName: value("bank_name"),
    bankAccountName: value("bank_account_name"),
    bankAccountNumber,
    qrUrl: value("pay_qr_url") || null,
    note: value("payment_instructions"),
    missing:
      (!gcashNumber && !bankAccountNumber) ||
      PLACEHOLDERS.has(gcashNumber) ||
      PLACEHOLDERS.has(bankAccountNumber),
  };
}

/** Where a student can reach the review center when something is wrong. */
export const PAYMENTS_SUPPORT_EMAIL = "support@teacherceppee.com";
