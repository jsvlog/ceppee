import type { Track } from "@/lib/types";

/**
 * The reading library is split in two: each exam has its own shelf.
 *
 *   /read      → LET books only
 *   /read/cse  → CSE books only
 *
 * One shared URL used to mix both exams on a single page, which made a LET
 * student scroll past Civil Service notes (and vice versa).
 */
export const SHELF_HREF: Record<Track, string> = { LET: "/read", CSE: "/read/cse" };

/** Where to send someone who wants the shelf for `track`. */
export function shelfHref(track: Track): string {
  return SHELF_HREF[track] ?? SHELF_HREF.LET;
}

/** CSE book slugs start with `cse-` (see reading_books); used to keep the
 *  drawer highlight on the right exam while a reader is inside a book. */
export function shelfTrackFromPath(pathname: string): Track | null {
  if (pathname === "/read/cse" || pathname.startsWith("/read/cse/") || pathname.startsWith("/read/cse-")) {
    return "CSE";
  }
  if (pathname === "/read" || pathname.startsWith("/read/")) return "LET";
  return null;
}
