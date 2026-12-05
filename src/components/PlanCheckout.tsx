"use client";

import { useState } from "react";
import type { Track } from "@/lib/types";
import type { PlanId } from "@/lib/paymongo";
import type { PaymentInstructions } from "@/lib/payment-instructions";
import ManualPayModal from "@/components/ManualPayModal";

export interface PlanOption {
  id: PlanId;
  price: number;
  label: string;
  blurb: string;
  badge?: string;
  /** The subject this option unlocks (the ₱299 plan). */
  subject?: string;
  /** The majorship this option unlocks when the subject is Specialization. */
  major?: string;
  /** Set when the buyer already owns it — the button turns into a receipt. */
  ownedUntil?: string | null;
  /** "season" shows "one time", a number shows "/ N days". */
  term: "season" | number;
  /** Rendered first, with the heavier styling. */
  featured?: boolean;
}

/**
 * The ways to pay, for one track (and one level, on LET). Prices come from the
 * server — they must match PLANS in @/lib/paymongo.
 *
 * Payment is manual: a button opens the transfer instructions and the receipt
 * form. Nothing goes to a gateway, and nothing unlocks until an admin checks the
 * receipt — see /api/payment-request and the admin Payments tab.
 */
export default function PlanCheckout({
  track,
  plans,
  isSignedIn,
  activeUntil,
  defaultName = "",
  instructions,
  columns = 1,
  level = null,
}: {
  track: Track;
  plans: PlanOption[];
  isSignedIn: boolean;
  /** Whole-track pass already running, shown as a banner. */
  activeUntil: string | null;
  /** Pre-fills the "name on the account" field in the receipt form. */
  defaultName?: string;
  instructions: PaymentInstructions;
  columns?: 1 | 2;
  /** elementary | secondary — the LET level the pricing page is showing. */
  level?: "elementary" | "secondary" | null;
}) {
  const [open, setOpen] = useState<PlanOption | null>(null);
  const isLET = track === "LET";
  const accentBtn = isLET ? "btn-gold" : "btn-primary";

  const start = (plan: PlanOption) => {
    if (!isSignedIn) {
      window.location.href = `/login?mode=signup&next=${encodeURIComponent("/pricing")}`;
      return;
    }
    setOpen(plan);
  };

  return (
    <div className={`space-y-3 ${columns === 2 ? "sm:grid sm:grid-cols-2 sm:gap-4 sm:space-y-0" : ""}`}>
      {activeUntil && (
        <div
          className={`rounded-xl px-3 py-2 text-xs font-bold sm:col-span-2 ${
            isLET ? "bg-[#fef9c3] text-[#92400e]" : "bg-[#dcfce7] text-[#15803d]"
          }`}
        >
          ✓ Active until {activeUntil}. Buying more adds to the end, never cuts it short.
        </div>
      )}

      {plans.map((p) => {
        // A majorship card is plan "subject" + subject "Specialization" + its
        // major — without the major every majorship shares one key and React
        // drops all but the first.
        const key = p.id + (p.subject ?? "") + (p.major ?? "");
        const tinted = p.featured || p.ownedUntil;
        return (
          <div
            key={key}
            className={`rounded-2xl border-2 p-4 ${
              p.ownedUntil
                ? "border-[#16a34a] bg-[#f0fdf4]"
                : p.featured
                  ? isLET
                    ? "border-[#d4af37] bg-[#fffdf5]"
                    : "border-[#16a34a] bg-[#f0fdf4]"
                  : "border-[#e6efe1] bg-white"
            }`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-lg font-black text-[#16331f]">{p.label}</span>
                {p.badge && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-white ${
                      isLET ? "bg-[#ca8a04]" : "bg-[#16a34a]"
                    }`}
                  >
                    {p.badge}
                  </span>
                )}
              </div>
              <div className="text-right">
                <span className="text-2xl font-black text-[#16331f]">₱{p.price.toLocaleString()}</span>
                <span className="ml-1 text-xs text-[#5c7863]">
                  {p.term === "season" ? "one time" : `/ ${p.term} days`}
                </span>
              </div>
            </div>
            <p className="mt-1 text-xs text-[#5c7863]">{p.blurb}</p>

            {p.ownedUntil ? (
              <div className="mt-3 w-full rounded-xl bg-[#16a34a] py-3 text-center text-sm font-bold text-white">
                ✓ Unlocked until {p.ownedUntil}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => start(p)}
                className={`mt-3 w-full py-3 text-sm ${
                  tinted
                    ? accentBtn
                    : "rounded-xl border border-[#d9e6d3] bg-white font-bold text-[#3d5c44] hover:border-[#d4af37]"
                }`}
              >
                {isSignedIn
                  ? `Get this pass — ₱${p.price.toLocaleString()}`
                  : "Create account to pay"}
              </button>
            )}
          </div>
        );
      })}

      <p className="text-center text-[11px] text-[#94a896] sm:col-span-2">
        Pay by GCash, Maya or bank transfer, then send us the receipt. Your pass switches on as soon as we
        check it — usually within a few hours.
      </p>

      {open && (
        <ManualPayModal
          track={track}
          plan={open}
          level={level}
          instructions={instructions}
          defaultName={defaultName}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
