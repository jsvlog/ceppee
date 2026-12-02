import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — Teacher Ceppee Review",
  description:
    "What Teacher Ceppee Review collects, why, who processes it, and how to ask us to correct or delete it.",
};

const SUPPORT_EMAIL = "lizardojohnsonc@gmail.com";
const UPDATED = "2 December 2026";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-lg font-bold text-[#16331f]">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-[#3d5c44]">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div className="gradient-hero relative overflow-hidden px-4 py-14 sm:px-6">
      <div className="orb orb-green -left-24 -top-24" />
      <div className="orb orb-gold -right-20 -bottom-24" />
      <div className="relative mx-auto max-w-3xl">
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#5c7863]">
          Last updated {UPDATED}
        </p>
        <h1 className="text-3xl font-extrabold text-[#16331f] sm:text-4xl">Privacy Policy</h1>
        <p className="mt-3 text-sm leading-relaxed text-[#5c7863]">
          Teacher Ceppee Review is a review platform for the Philippine Civil Service Exam (CSE)
          and the Licensure Examination for Teachers (LET). This page explains, in plain words,
          what we keep about you and what we never do with it.
        </p>

        <div className="card mt-8 p-6 sm:p-8">
          <Section title="Who we are">
            <p>
              Teacher Ceppee Review (&ldquo;we&rdquo;, &ldquo;us&rdquo;) is a Philippine review
              service run by Teacher Ceppee. For anything on this page, the person responsible for
              your data can be reached at{" "}
              <a className="font-semibold text-[#15803d] underline" href={`mailto:${SUPPORT_EMAIL}`}>
                {SUPPORT_EMAIL}
              </a>{" "}
              or through{" "}
              <a
                className="font-semibold text-[#15803d] underline"
                href="https://m.me/teacherceppee"
                target="_blank"
                rel="noopener noreferrer"
              >
                Messenger
              </a>
              .
            </p>
          </Section>

          <Section title="What we collect">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong className="text-[#16331f]">Account details</strong> — your full name, email
                address, and a password. The password is stored as a one-way hash by our
                authentication provider; we never see it.
              </li>
              <li>
                <strong className="text-[#16331f]">Signing in with Google</strong> — if you choose
                Continue with Google, Google tells us your name, email address and profile picture
                so we can create or match your account. We do not receive your Google password and
                we do not read your Gmail, Drive or anything else in that account.
              </li>
              <li>
                <strong className="text-[#16331f]">Subscription and payment records</strong> — which
                pass you bought, when it starts and ends, the amount, and — for manual GCash, Maya
                or bank transfers — the reference number, the name and contact you gave us, and the
                receipt you uploaded.
              </li>
              <li>
                <strong className="text-[#16331f]">Study activity</strong> — the sets and drills you
                answer, your score per set, the items you got wrong, flashcards and study-room
                messages, so progress, mistake review and the leaderboard can work.
              </li>
              <li>
                <strong className="text-[#16331f]">Technical basics</strong> — a session cookie that
                keeps you logged in, and ordinary server logs from our hosting provider.
              </li>
            </ul>
          </Section>

          <Section title="Why we hold it">
            <p>
              To run your account, give you access to what you paid for, show your progress and
              mistakes, run the leaderboard you choose to appear on, verify manual payments, answer
              your support messages, and keep the service from being abused.
            </p>
          </Section>

          <Section title="Who else touches it">
            <p>
              We do not sell your data and we do not hand it to advertisers. We use a small number
              of service providers who process it for us: Supabase (accounts, database and receipt
              file storage) and Vercel (website hosting). They are bound to use it only to run the
              service. We will also disclose information if Philippine law or a valid court order
              requires it.
            </p>
          </Section>

          <Section title="How long we keep it">
            <p>
              Account and study data stay while your account exists. Payment records are kept for as
              long as accounting and tax rules require. If you ask us to delete your account, we
              remove your profile and study data; what we are legally required to keep (for example,
              an issued receipt) stays, and nothing else.
            </p>
          </Section>

          <Section title="Your rights">
            <p>
              Under the Data Privacy Act of 2012 (Republic Act No. 10173) you can ask to see what we
              hold about you, have mistakes corrected, have your data erased, object to how it is
              used, or complain to the National Privacy Commission. Email{" "}
              <a className="font-semibold text-[#15803d] underline" href={`mailto:${SUPPORT_EMAIL}`}>
                {SUPPORT_EMAIL}
              </a>{" "}
              and we will answer within a reasonable time, normally a few days.
            </p>
          </Section>

          <Section title="Cookies">
            <p>
              We set one kind of cookie: the session cookie that keeps you signed in, plus a small
              preference for light or dark mode. No advertising or cross-site tracking cookies are
              used, so there is no cookie banner to dismiss.
            </p>
          </Section>

          <Section title="Who this is for">
            <p>
              The service is made for people preparing for the CSE and LET. It is not directed at
              children below 13, and we do not knowingly keep their data — tell us and we will remove
              it.
            </p>
          </Section>

          <Section title="Changes">
            <p>
              If this policy changes in a way that matters, we will update the date at the top and,
              for significant changes, tell you inside the app. Continuing to use the service after
              an update means the new version applies.
            </p>
          </Section>

          <p className="mt-8 border-t border-[#d9e6d3] pt-6 text-xs text-[#94a896]">
            Questions about this page? Message us at{" "}
            <a className="font-semibold text-[#15803d] underline" href={`mailto:${SUPPORT_EMAIL}`}>
              {SUPPORT_EMAIL}
            </a>
            <br />
            <Link href="/terms" className="underline hover:text-[#16331f]">Terms of Service</Link>
            {" · "}
            <Link href="/data-deletion" className="underline hover:text-[#16331f]">
              Delete my data
            </Link>
            {" · "}
            <Link href="/" className="underline hover:text-[#16331f]">Back to the homepage</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
