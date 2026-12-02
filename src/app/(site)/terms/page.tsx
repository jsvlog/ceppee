import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service — Teacher Ceppee Review",
  description:
    "The rules for using Teacher Ceppee Review: accounts, passes, payments, refunds and content.",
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

export default function TermsPage() {
  return (
    <div className="gradient-hero relative overflow-hidden px-4 py-14 sm:px-6">
      <div className="orb orb-green -left-24 -top-24" />
      <div className="orb orb-gold -right-20 -bottom-24" />
      <div className="relative mx-auto max-w-3xl">
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#5c7863]">
          Last updated {UPDATED}
        </p>
        <h1 className="text-3xl font-extrabold text-[#16331f] sm:text-4xl">Terms of Service</h1>
        <p className="mt-3 text-sm leading-relaxed text-[#5c7863]">
          These are the rules for using Teacher Ceppee Review. They are written to be read, not to
          hide anything. If you do not agree with them, please do not create an account.
        </p>

        <div className="card mt-8 p-6 sm:p-8">
          <Section title="What we are">
            <p>
              Teacher Ceppee Review is an online review service for the Philippine Civil Service
              Exam (CSE) and the Licensure Examination for Teachers (LET): practice sets, drills,
              flashcards, reading materials and mock exams. It is a study aid, not an official
              body. Passing or failing the actual exam depends on you; we make no promise about
              your score or result.
            </p>
          </Section>

          <Section title="Your account">
            <p>
              Use one account per person, with details that are yours and true. Keep your password
              to yourself, and use Continue with Google or Facebook if you would rather not keep
              one. You are responsible for what happens under your account. If we see an account
              being shared, sold or used to copy our material, we may suspend it.
            </p>
          </Section>

          <Section title="What you buy, and what it unlocks">
            <p>
              Passes are sold per track (CSE or LET) and per scope: a whole track, a level (BEED or
              BSED), or a single subject. A pass unlocks only the scope it names, for the period
              printed on the pricing page at the moment you buy. Access starts when we approve your
              payment, not when you send it.
            </p>
          </Section>

          <Section title="Payments">
            <p>
              Payments are made by GCash, Maya or bank transfer, and approved by a person — usually
              within a few hours during the day. Your receipt must show the amount you were asked
              for. If the amount or reference does not match, approval waits until we can sort it
              out with you.
            </p>
          </Section>

          <Section title="Refunds">
            <p>
              If you were charged twice, sent the wrong amount, or paid and never received access,
              message us and we will refund it in full. Once your pass has been approved and you
              have started using the material, the sale is final — the content cannot be taken back.
              Change of mind after access is granted is not refundable.
            </p>
          </Section>

          <Section title="Our material">
            <p>
              The questions, explanations, lessons and design are Teacher Ceppee&rsquo;s work. Use
              them for your own study. Do not copy, resell, publish or feed them into another
              product, and do not scrape the site with a script or bot. Accounts used that way are
              closed without refund.
            </p>
          </Section>

          <Section title="Availability">
            <p>
              We aim to be available all the time, but maintenance, hosting outages or force majeure
              can interrupt the service. We will fix problems as quickly as we can. If an
              interruption is long, message us and we will extend the affected passes.
            </p>
          </Section>

          <Section title="Closing your account">
            <p>
              You can ask us to delete your account at any time — see{" "}
              <Link href="/data-deletion" className="font-semibold text-[#15803d] underline">
                data deletion
              </Link>
              . We may close an account that breaks these terms, and we will tell you why.
            </p>
          </Section>

          <Section title="Changes and law">
            <p>
              We may update these terms; the date above changes when we do, and continuing to use
              the site means you accept the new version. These terms follow the laws of the
              Republic of the Philippines. Questions:{" "}
              <a className="font-semibold text-[#15803d] underline" href={`mailto:${SUPPORT_EMAIL}`}>
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </Section>

          <p className="mt-8 border-t border-[#d9e6d3] pt-6 text-xs text-[#94a896]">
            See also our{" "}
            <Link href="/privacy" className="underline hover:text-[#16331f]">
              Privacy Policy
            </Link>{" "}
            ·{" "}
            <Link href="/" className="underline hover:text-[#16331f]">
              Back to the homepage
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
