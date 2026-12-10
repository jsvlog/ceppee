"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Track } from "@/lib/types";
import type { PlanId } from "@/lib/paymongo";
import type { PaymentInstructions } from "@/lib/payment-instructions";
import { fingerprintFile, type ReceiptFingerprint } from "@/lib/receipt";

export interface ManualPlan {
  id: PlanId;
  price: number;
  label: string;
  /** The paper this option unlocks (the ₱230 plans). */
  subject?: string;
  major?: string;
}

const METHODS = [
  { id: "gcash", label: "GCash", emoji: "💙" },
  { id: "maya", label: "Maya", emoji: "💚" },
  { id: "bank", label: "Bank transfer", emoji: "🏦" },
  { id: "other", label: "Other e-wallet", emoji: "📲" },
] as const;

const MAX_BYTES = 5 * 1024 * 1024;

const money = (n: number) => `₱${n.toLocaleString("en-PH")}`;

function CopyPill({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          /* clipboard blocked — the number is right there to type */
        }
      }}
      className="shrink-0 rounded-lg border border-[#d9e6d3] bg-white px-2.5 py-1 text-[11px] font-bold text-[#15803d] hover:border-[#16a34a]"
    >
      {copied ? "Copied ✓" : "Copy"}
    </button>
  );
}

/**
 * Manual payment: show where to send the money, then take the receipt.
 *
 * Used from the pricing page in place of the hosted checkout. The browser
 * uploads the receipt into the private `payment-proofs` bucket under the
 * student's own folder and posts the transfer details to
 * /api/payment-request; access is granted later, by an admin, in the dashboard.
 */
export default function ManualPayModal({
  track,
  plan,
  level,
  instructions,
  defaultName,
  onClose,
}: {
  track: Track;
  plan: ManualPlan;
  level: "elementary" | "secondary" | null;
  instructions: PaymentInstructions;
  defaultName: string;
  onClose: () => void;
}) {
  const [step, setStep] = useState<"pay" | "proof" | "done">("pay");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<{ id: string; reference: string } | null>(null);

  const [method, setMethod] = useState<(typeof METHODS)[number]["id"]>("gcash");
  const [payerName, setPayerName] = useState(defaultName);
  const [contact, setContact] = useState("");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  // Fingerprinted on pick so the admin can spot a receipt that has already been
  // used by another account (see src/lib/receipt.ts).
  const [print, setPrint] = useState<ReceiptFingerprint | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const accent = track === "LET" ? "from-[#ca8a04] to-[#d4af37]" : "from-[#15803d] to-[#16a34a]";

  const pickFile = (f: File | null) => {
    setError(null);
    if (!f) {
      setFile(null);
      return;
    }
    if (f.size > MAX_BYTES) {
      setError("That file is over 5 MB. A screenshot or a photo of the receipt is enough.");
      return;
    }
    setFile(f);
    setPrint(null);
    void fingerprintFile(f).then(setPrint).catch(() => setPrint(null));
  };

  const submit = async () => {
    setError(null);
    if (!file) {
      setError("Attach a screenshot or photo of your receipt.");
      return;
    }
    if (!payerName.trim()) {
      setError("Type the name on the account you paid from.");
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        window.location.href = `/login?next=${encodeURIComponent("/pricing")}`;
        return;
      }

      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("payment-proofs")
        .upload(path, file, { contentType: file.type || "image/jpeg", upsert: false });
      if (uploadError) throw new Error(`Could not upload the receipt: ${uploadError.message}`);

      // The file was hashed when it was picked; hash here only if that failed
      // (a huge image, a PDF) so a slow scan never blocks the upload.
      const fp = print ?? (await fingerprintFile(file));
      const res = await fetch("/api/payment-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          track,
          plan: plan.id,
          subject: plan.subject,
          major: plan.major,
          level,
          method,
          reference,
          paid_on: paidOn,
          payer_name: payerName,
          payer_contact: contact,
          note,
          proof_path: path,
          proof_sha256: fp.sha256,
          proof_phash: fp.phash,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        id?: string;
        reference?: string;
        error?: string;
      };
      if (!res.ok || !json.id) throw new Error(json.error || "Could not send your payment.");
      setTicket({ id: json.id, reference: json.reference ?? "" });
      setStep("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  // Only a real account is shown; a seeded placeholder is hidden rather than
  // printed as somewhere to send money.
  const hasGcash = instructions.gcashReady;
  const hasBank = instructions.bankReady;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* header */}
        <div className={`bg-gradient-to-r ${accent} px-6 py-5 text-white`}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-black uppercase tracking-widest text-white/80">
                {track} review · {plan.label}
                {plan.subject ? ` · ${plan.major ?? plan.subject}` : ""}
              </p>
              <p className="mt-1 text-3xl font-black">
                {money(plan.price)}{" "}
                <span className="text-sm font-bold text-white/80">
                  {step === "done" ? "sent — under review" : "to pay"}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="px-6 py-5">
          {/* steps */}
          <div className="mb-5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide">
            {(["pay", "proof", "done"] as const).map((s, i) => {
              const order = ["pay", "proof", "done"].indexOf(step);
              const on = order >= i;
              const current = order === i;
              return (
                <div key={s} className="flex flex-1 items-center gap-2">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      current
                        ? "bg-[#fef9c3] text-[#92400e] ring-2 ring-[#d4af37]"
                        : on
                          ? "bg-[#16a34a] text-white"
                          : "bg-[#eef4ea] text-[#94a896]"
                    }`}
                  >
                    {order > i ? "✓" : i + 1}
                  </span>
                  <span className={on ? "text-[#16331f]" : "text-[#94a896]"}>
                    {s === "pay" ? "Send payment" : s === "proof" ? "Send receipt" : "Under review"}
                  </span>
                  {i < 2 && <span className="hidden h-px flex-1 bg-[#e6efe1] sm:block" />}
                </div>
              );
            })}
          </div>

          {step === "pay" && (
            <div className="space-y-4">
              <p className="text-sm text-[#3d5c44]">
                Send exactly{" "}
                <strong className="text-[#16331f]">{money(plan.price)}</strong> to any account below, then tap
                “I've sent it” and upload the receipt.
              </p>

              {instructions.missing && (
                <p className="rounded-xl border border-amber-200 bg-[#fffbeb] px-3 py-2 text-xs font-semibold text-[#b45309]">
                  Our payment details are being finalised. Message us on Facebook before sending anything.
                </p>
              )}

              {!hasGcash && !hasBank && (
                <p className="rounded-xl bg-[#f6faf4] px-3 py-2 text-xs text-[#5c7863]">
                  No account is open for online transfer yet — message us on Facebook and we will finish your
                  enrolment by hand.
                </p>
              )}

              {hasGcash && (
                <div className="rounded-2xl border-2 border-[#bfe3c8] bg-[#f0fdf4] p-4">
                  <div className="mb-2 flex items-center gap-2 text-sm font-black text-[#16331f]">
                    <span className="rounded-md bg-[#007dfe] px-1.5 py-0.5 text-[10px] font-black text-white">GCash</span>
                    GCash transfer
                  </div>
                  <dl className="space-y-1.5 text-sm text-[#3d5c44]">
                    {instructions.gcashName && (
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-[#5c7863]">Account name</dt>
                        <dd className="flex items-center gap-2 font-semibold">
                          {instructions.gcashName}
                          <CopyPill value={instructions.gcashName} />
                        </dd>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-[#5c7863]">Account number</dt>
                      <dd className="flex items-center gap-2">
                        <span className="text-lg font-black tracking-wide text-[#16331f]">{instructions.gcashNumber}</span>
                        <CopyPill value={instructions.gcashNumber} />
                      </dd>
                    </div>
                  </dl>
                  {instructions.qrGcashUrl && (
                    <div className="mt-3 border-t border-[#bfe3c8] pt-3 text-center">
                      <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#5c7863]">
                        or scan the GCash QR
                      </p>
                      <a href={instructions.qrGcashUrl} target="_blank" rel="noreferrer" className="inline-block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={instructions.qrGcashUrl}
                          alt="GCash QR code"
                          className="mx-auto h-40 w-40 rounded-lg bg-white object-contain p-1"
                        />
                      </a>
                    </div>
                  )}
                </div>
              )}

              {hasBank && (
                <div className="rounded-2xl border border-[#e6efe1] bg-[#f6faf4] p-4">
                  <div className="mb-2 text-sm font-black text-[#16331f]">
                    🏦 {instructions.bankName || "Bank transfer"}
                  </div>
                  <dl className="space-y-1.5 text-sm text-[#3d5c44]">
                    {instructions.bankAccountName && (
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-[#5c7863]">Account name</dt>
                        <dd className="flex items-center gap-2 font-semibold">
                          {instructions.bankAccountName}
                          <CopyPill value={instructions.bankAccountName} />
                        </dd>
                      </div>
                    )}
                    {instructions.bankAccountNumber && (
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-[#5c7863]">Account number</dt>
                        <dd className="flex items-center gap-2 font-semibold">
                          {instructions.bankAccountNumber}
                          <CopyPill value={instructions.bankAccountNumber} />
                        </dd>
                      </div>
                    )}
                  </dl>
                  {instructions.qrBankUrl && (
                    <div className="mt-3 border-t border-[#e6efe1] pt-3 text-center">
                      <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#5c7863]">
                        or scan the {instructions.bankName || "bank"} QR
                      </p>
                      <a href={instructions.qrBankUrl} target="_blank" rel="noreferrer" className="inline-block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={instructions.qrBankUrl}
                          alt="Bank QR code"
                          className="mx-auto h-40 w-40 rounded-lg bg-white object-contain p-1"
                        />
                      </a>
                    </div>
                  )}
                </div>
              )}

              {!instructions.qrGcashUrl && !instructions.qrBankUrl && (
                <p className="text-center text-[11px] text-[#94a896]">
                  No QR code yet — type or copy the account details above into your GCash or bank app.
                </p>
              )}

              <p className="rounded-xl bg-[#f6faf4] px-3 py-2 text-xs text-[#5c7863]">
                💡 Put your <strong>full name</strong> or the email you signed up with in the GCash / bank
                “message” or “note” field. It is how we match your payment to your account.
              </p>

              {instructions.note && <p className="text-xs text-[#94a896]">{instructions.note}</p>}

              <button type="button" onClick={() => setStep("proof")} className="btn-primary w-full py-3.5 text-sm">
                I&apos;ve sent the payment — next: upload receipt →
              </button>
            </div>
          )}

          {step === "proof" && (
            <div className="space-y-3">
              <p className="text-sm text-[#3d5c44]">
                Fill this in so we can match your payment. Access opens as soon as an admin checks it — usually
                within a few hours, never longer than 24.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d5c44]">Name on the account *</span>
                  <input
                    className="input-warm w-full"
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    placeholder="Juana Dela Cruz"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d5c44]">Mobile or email</span>
                  <input
                    className="input-warm w-full"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="0917 123 4567"
                  />
                </label>
              </div>

              <div>
                <span className="mb-1 block text-xs font-bold text-[#3d5c44]">How did you pay? *</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {METHODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMethod(m.id)}
                      className={`rounded-xl border-2 px-2 py-2 text-xs font-bold transition ${
                        method === m.id
                          ? "border-[#16a34a] bg-[#f0fdf4] text-[#16331f]"
                          : "border-[#e6efe1] bg-white text-[#5c7863] hover:border-[#d4af37]"
                      }`}
                    >
                      <span className="mr-1">{m.emoji}</span>
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d5c44]">
                    Reference number <span className="font-normal text-[#94a896]">(optional)</span>
                  </span>
                  <input
                    className="input-warm w-full"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="Skip it if you like — the receipt is enough"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d5c44]">Date you paid</span>
                  <input
                    type="date"
                    className="input-warm w-full"
                    value={paidOn}
                    onChange={(e) => setPaidOn(e.target.value)}
                  />
                </label>
              </div>

              <div>
                <span className="mb-1 block text-xs font-bold text-[#3d5c44]">Proof of payment *</span>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className={`flex w-full items-center gap-3 rounded-xl border-2 border-dashed px-4 py-4 text-left transition ${
                    file ? "border-[#16a34a] bg-[#f0fdf4]" : "border-[#d9e6d3] bg-[#f6faf4] hover:border-[#16a34a]"
                  }`}
                >
                  <span className="text-2xl">{file ? "🧾" : "📤"}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-[#16331f]">
                      {file ? file.name : "Screenshot or photo of the receipt"}
                    </span>
                    <span className="block text-[11px] text-[#5c7863]">
                      {file
                        ? `${(file.size / 1024 / 1024).toFixed(2)} MB — tap to change`
                        : "JPG, PNG or PDF, up to 5 MB"}
                    </span>
                  </span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
                />
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[#3d5c44]">Anything we should know?</span>
                <textarea
                  className="input-warm w-full"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional — e.g. I paid from my mother's GCash."
                />
              </label>

              {error && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep("pay")}
                  disabled={busy}
                  className="rounded-xl border border-[#d9e6d3] bg-white px-4 py-3 text-sm font-bold text-[#3d5c44] disabled:opacity-40"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={busy}
                  className="btn-primary flex-1 py-3 text-sm disabled:opacity-60"
                >
                  {busy ? "Sending…" : `Send my ${money(plan.price)} payment for review`}
                </button>
              </div>
              <p className="text-center text-[11px] text-[#94a896]">
                We only use the receipt to check your payment. Your pass opens on this same account.
              </p>
            </div>
          )}

          {step === "done" && (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#dcfce7] text-3xl">
                🎉
              </div>
              <div>
                <h3 className="text-xl font-black text-[#16331f]">Payment sent for review</h3>
                <p className="mx-auto mt-2 max-w-sm text-sm text-[#5c7863]">
                  Thank you! We are checking your receipt now — access unlocks automatically the moment it is
                  approved, usually within a few hours.
                </p>
              </div>
              {ticket?.reference && (
                <p className="rounded-xl bg-[#f6faf4] px-3 py-2 text-xs font-bold text-[#3d5c44]">
                  Your reference: <span className="tracking-widest text-[#16331f]">{ticket.reference}</span>
                </p>
              )}
              <div className="rounded-2xl border border-[#e6efe1] bg-white p-4 text-left text-xs text-[#5c7863]">
                <p className="mb-1 font-bold text-[#16331f]">What happens next</p>
                <ol className="list-decimal space-y-1 pl-4">
                  <li>An admin opens the receipt you sent.</li>
                  <li>If the amount matches, your {plan.label} pass switches on by itself.</li>
                  <li>
                    Track it under <strong>Payment history</strong> on your dashboard. If something is unclear we
                    message you at the number or email you gave.
                  </li>
                </ol>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <a href="/dashboard" className="btn-primary flex-1 py-3 text-center text-sm">
                  Go to my dashboard
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[#d9e6d3] bg-white px-4 py-3 text-sm font-bold text-[#3d5c44]"
                >
                  Keep browsing
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
