import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Delete your data — Teacher Ceppee Review",
  description:
    "How to ask Teacher Ceppee Review to delete your account and study data, and exactly what is removed.",
};

const SUPPORT_EMAIL = "lizardojohnsonc@gmail.com";
const UPDATED = "2 December 2026";

export default function DataDeletionPage() {
  return (
    <div className="gradient-hero relative overflow-hidden px-4 py-14 sm:px-6">
      <div className="orb orb-green -left-24 -top-24" />
      <div className="orb orb-gold -right-20 -bottom-24" />
      <div className="relative mx-auto max-w-3xl">
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#5c7863]">
          Last updated {UPDATED}
        </p>
        <h1 className="text-3xl font-extrabold text-[#16331f] sm:text-4xl">
          Delete your account and data
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#5c7863]">
          You can ask us to delete everything we hold about you, at any time, for any reason. You do
          not have to tell us why.
        </p>

        <div className="card mt-8 p-6 sm:p-8">
          <section className="mt-2">
            <h2 className="mb-2 text-lg font-bold text-[#16331f]">How to ask</h2>
            <div className="space-y-3 text-sm leading-relaxed text-[#3d5c44]">
              <p>Send us one message, using whichever is easiest:</p>
              <ul className="list-disc space-y-2 pl-5">
                <li>
                  Email{" "}
                  <a
                    className="font-semibold text-[#15803d] underline"
                    href={`mailto:${SUPPORT_EMAIL}?subject=Delete%20my%20account`}
                  >
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  with the subject &ldquo;Delete my account&rdquo;
                </li>
                <li>
                  Message{" "}
                  <a
                    className="font-semibold text-[#15803d] underline"
                    href="https://m.me/teacherceppee"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    m.me/teacherceppee
                  </a>
                </li>
              </ul>
              <p>
                Tell us the email address on the account (or the Google / Facebook address you sign
                in with). That is all we need — no ID, no forms.
              </p>
            </div>
          </section>

          <section className="mt-8">
            <h2 className="mb-2 text-lg font-bold text-[#16331f]">What we delete</h2>
            <div className="space-y-3 text-sm leading-relaxed text-[#3d5c44]">
              <ul className="list-disc space-y-2 pl-5">
                <li>Your account and sign-in method (password hash, or the Google/Facebook link).</li>
                <li>Your profile: name, email, badge or label set by an admin.</li>
                <li>
                  Study data: answers, scores, mistakes, flashcards, study-room messages, leaderboard
                  entries.
                </li>
                <li>Receipts and payment proofs you uploaded.</li>
              </ul>
              <p>
                We finish within a few days, usually the same day, and reply to confirm. Once your
                account is gone you cannot sign in again, and any pass you bought stops working —
                deletion is not a refund.
              </p>
            </div>
          </section>

          <section className="mt-8">
            <h2 className="mb-2 text-lg font-bold text-[#16331f]">What has to stay</h2>
            <div className="space-y-3 text-sm leading-relaxed text-[#3d5c44]">
              <p>
                Philippine accounting and tax rules require us to keep a record that a payment was
                made — amount, date and reference number — after the rest is removed. Nothing else
                is kept.
              </p>
            </div>
          </section>

          <section className="mt-8">
            <h2 className="mb-2 text-lg font-bold text-[#16331f]">
              If you signed in with Facebook or Google
            </h2>
            <div className="space-y-3 text-sm leading-relaxed text-[#3d5c44]">
              <p>
                Removing our app in Facebook or Google only stops that future sign-in; it does not
                delete the account we hold. Send the message above and we will delete it here.
              </p>
            </div>
          </section>

          <p className="mt-8 border-t border-[#d9e6d3] pt-6 text-xs text-[#94a896]">
            More detail in our{" "}
            <Link href="/privacy" className="underline hover:text-[#16331f]">
              Privacy Policy
            </Link>{" "}
            ·{" "}
            <Link href="/terms" className="underline hover:text-[#16331f]">
              Terms of Service
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
