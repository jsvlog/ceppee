import type { Metadata } from "next";
import ReadingLibrary from "@/components/ReadingLibrary";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "LET Reading Materials",
  description:
    "Review notes for the Licensure Exam for Teachers — General Education, Professional Education and every majorship — written to be read, not skimmed.",
};

/** The LET shelf: LET books only. The CSE shelf lives at /read/cse. */
export default function LetReadingPage() {
  return <ReadingLibrary track="LET" />;
}
