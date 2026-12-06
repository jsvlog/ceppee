import type { Metadata } from "next";
import ReadingLibrary from "@/components/ReadingLibrary";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "CSE Reading Materials",
  description:
    "Review notes for the Civil Service Exam — General Information, Verbal, Numerical, Analytical and Clerical Ability — written to be read, not skimmed.",
};

/** The CSE shelf: Civil Service books only. The LET shelf lives at /read. */
export default function CseReadingPage() {
  return <ReadingLibrary track="CSE" />;
}
