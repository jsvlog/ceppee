import { createClient } from "@/lib/supabase/server";

/**
 * Where a student sends a manual payment. Everything here is editable in
 * Admin → Settings, so the owner can change an account number or swap a QR
 * image without a deploy.
 *
 * The GCash and bank blocks mirror each other on purpose — account name plus
 * account number, both copyable in the payment window — because two different
 * field sets read as a mistake.
 */
export interface PaymentInstructions {
  /** GCash account holder. */
  gcashName: string;
  /** The 11-digit GCash number. */
  gcashNumber: string;
  /** Public URL of the GCash QR image (payment-qr bucket). */
  qrGcashUrl: string | null;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  /** Public URL of the bank QR image (payment-qr bucket). */
  qrBankUrl: string | null;
  /** Free-text line shown above the form. */
  note: string;
  /** True when the GCash details are real (not the seeded placeholder). */
  gcashReady: boolean;
  /** True when the bank details are real (not the seeded placeholder). */
  bankReady: boolean;
  /** True when neither method can actually take money yet. */
  missing: boolean;
}

const KEYS = [
  "gcash_name",
  "gcash_number",
  "pay_qr_gcash",
  "bank_name",
  "bank_account_name",
  "bank_account_number",
  "pay_qr_bank",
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
  // A seeded placeholder is not an account: showing "0917 000 0000" as a place
  // to send money is worse than showing nothing at all.
  const gcashReady = Boolean(gcashNumber) && !PLACEHOLDERS.has(gcashNumber);
  const bankReady = Boolean(bankAccountNumber) && !PLACEHOLDERS.has(bankAccountNumber);

  return {
    gcashName: value("gcash_name"),
    gcashNumber,
    qrGcashUrl: value("pay_qr_gcash") || null,
    bankName: value("bank_name"),
    bankAccountName: value("bank_account_name"),
    bankAccountNumber,
    qrBankUrl: value("pay_qr_bank") || null,
    note: value("payment_instructions"),
    gcashReady,
    bankReady,
    missing: !gcashReady && !bankReady,
  };
}

/** Where a student can reach the review center when something is wrong. */
export const PAYMENTS_SUPPORT_EMAIL = "support@teacherceppee.com";
