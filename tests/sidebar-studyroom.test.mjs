import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

test("signed-in users on / are redirected straight to /dashboard (no marketing homepage)", () => {
  const home = read("src/app/(site)/page.tsx");
  assert.match(home, /const \{ user \} = await getUserContext\(\)/);
  assert.match(home, /if \(user\) redirect\("\/dashboard"\)/);
});

test("site layout renders AppSidebar drawer for signed-in users and Navbar only for guests", () => {
  const layout = read("src/app/(site)/layout.tsx");
  assert.match(layout, /import AppSidebar from "@\/components\/AppSidebar"/);
  assert.match(layout, /if \(user\)/);
  assert.match(layout, /<AppSidebar/);
  assert.match(layout, /<Navbar user=\{null\} isAdmin=\{false\} \/>/);
});

test("left drawer groups the tools under a labelled LET group and a CSE group", () => {
  const sidebar = read("src/components/AppSidebar.tsx");
  // two exam groups, each with its own links (no shared /study/${trackSlug} entry)
  assert.match(sidebar, /const letItems: NavItem\[\]/);
  assert.match(sidebar, /const cseItems: NavItem\[\]/);
  assert.match(sidebar, /href: "\/study\/let\/flashcards"/);
  assert.match(sidebar, /href: "\/study\/cse\/flashcards"/);
  assert.match(sidebar, /href: "\/study\/let\/drill"/);
  assert.match(sidebar, /href: "\/study\/cse\/mistakes"/);
  assert.ok(!sidebar.includes("`/study/${trackSlug}/flashcards`"), "one shared flashcards link is the bug");
  // the group headers name the exam in full
  assert.match(sidebar, /Licensure Exam for Teachers/);
  assert.match(sidebar, /Civil Service Exam/);
  // Each exam keeps its own reading shelf: /read holds LET books, /read/cse holds CSE books
  assert.match(sidebar, /LET notes/);
  assert.match(sidebar, /CSE notes/);
  assert.match(sidebar, /href: "\/read\/cse"/);
  assert.match(sidebar, /Reading Materials/);
  assert.match(sidebar, /Study Room/);
  assert.match(sidebar, /Leaderboard/);
  assert.match(sidebar, /study desk/);
});

test("the flashcard / drill / mistakes pages say which exam is on screen and can switch", () => {
  const switcher = read("src/components/study/ExamSwitch.tsx");
  assert.match(switcher, /Showing/);
  assert.match(switcher, /only — /);
  const states = read("src/components/study/States.tsx");
  assert.match(states, /exam\?: \{ track: Track/);
  for (const page of ["drill", "flashcards", "mistakes"]) {
    const src = read(`src/app/(site)/study/[track]/${page}/page.tsx`);
    assert.match(src, new RegExp(`page: "${page}" as const`), `${page} must pass its own page key`);
    assert.ok(src.includes("<RunnerShell exam={exam}>"), `${page} must render the switch`);
  }
  assert.match(read("src/components/study/DrillSetup.tsx"), /Licensure Exam for Teachers/);
});

test("study room client renders channels list, chat feed, composer, and user badges", () => {
  const room = read("src/app/(site)/study-room/StudyRoomClient.tsx");
  assert.match(room, /import UserBadgePill from "@\/components\/UserBadgePill"/);
  assert.match(room, /Kwentuhan muna\?/);
  assert.match(room, /General &amp; Exam Lounges/);
  assert.match(room, /Core Subjects/);
  assert.match(room, /Majorships/);
  assert.match(room, /\/api\/study-room/);
});

test("study room moderation: cooldown + mute are enforced in SQL, not in the UI", () => {
  const sql = read("supabase/study-room-moderation.sql");
  // per-room cooldown column, mute table, and the one function both the API and
  // the INSERT policy call
  assert.match(sql, /add column if not exists cooldown_seconds/);
  assert.match(sql, /create table if not exists public\.study_room_mutes/);
  assert.match(sql, /create function public\.study_room_post_check\(p_room_id uuid\)/);
  assert.match(sql, /study_room_post_check\(room_id\) ->> 'ok'/);
  // an expired timed mute must not keep blocking
  assert.match(sql, /m\.muted_until is null or m\.muted_until > now\(\)/);

  const api = read("src/app/api/study-room/route.ts");
  assert.match(api, /rpc\("study_room_post_check"/);
  // the status rides along with every poll so the composer can disable itself
  assert.match(api, /return NextResponse\.json\(\{ messages: messages \?\? \[\], status \}\)/);
  assert.match(api, /code: status\.code/);

  const room = read("src/app/(site)/study-room/StudyRoomClient.tsx");
  // admin controls exist and are gated on isAdmin
  assert.match(room, /currentUser\.isAdmin && showModPanel/);
  assert.match(room, /set_room_cooldown/);
  assert.match(room, /mute_study_room_user/);
  assert.match(room, /unmute_study_room_user/);
  // a muted student gets a plain explanation, not a dead composer
  assert.match(room, /You are muted in this room/);
  // and a cooldown is a visible countdown, not a silent failure
  assert.match(room, /Cooldown — you can send again in/);

  const admin = read("src/app/api/admin/route.ts");
  for (const action of ["set_room_cooldown", "mute_study_room_user", "unmute_study_room_user"]) {
    assert.match(admin, new RegExp(`case "${action}":`), `${action} must exist on the admin endpoint`);
  }
  // a room editor must not be able to write an absurd cooldown
  assert.match(admin, /cooldown_seconds: Math\.min\(3600, Math\.max\(0/);
});

test("LET Mock Boards has no Quick Arena tab, and the timed papers stay reachable", () => {
  const hub = read("src/components/study/TrackGameHub.tsx");
  // the tab is CSE-only
  assert.match(hub, /\.\.\.\(isCSE \? \[\{ id: "arena" as const/);
  assert.match(hub, /\{isCSE && tab === "arena" && \(/);
  // but the four timed full papers and the free sampler move onto the map
  assert.match(hub, /\{isLET && regions\.length > 0 && mocks\.length > 0 && \(/);
  assert.match(hub, /Full blueprint mocks/);
  assert.match(hub, /Free sampler/);
  const sidebar = read("src/components/AppSidebar.tsx");
  assert.match(sidebar, /Campaign sets & timed papers/);
});

test("flashcards flip without scrolling and can be flipped back", () => {
  const runner = read("src/components/study/StudyRunner.tsx");
  // the flip control sits ABOVE the card, so it is never below the fold
  const headerAt = runner.indexOf("<RunnerHeader");
  const flipBtnAt = runner.indexOf("Flip to the answer");
  const cardAt = runner.indexOf("className={`flip-card cursor-pointer");
  assert.ok(headerAt > -1 && flipBtnAt > headerAt, "flip button must come after the header");
  assert.ok(cardAt > flipBtnAt, "flip button must come BEFORE the card, not after it");
  // flipping back is a real state toggle, not a one-way reveal
  assert.match(runner, /const flip = \(\) => setRevealed\(\(r\) => !r\)/);
  assert.match(runner, /Flip back to the question/);
  // and it works by tapping the card and by keyboard
  assert.match(runner, /onClick=\{flip\}/);
  assert.match(runner, /e\.key === " " \|\| e\.key === "Enter"/);
});

test("drill folds the explanation and keeps Next on screen", () => {
  const runner = read("src/components/study/StudyRunner.tsx");
  // the rationale is behind a toggle so a long one cannot push Next away
  assert.match(runner, /💡 Why\? ▼/);
  assert.match(runner, /\{key\.explanation && showWhy\[q\.id\] && \(/);
  // hotkeys are advertised on the page AND implemented
  assert.match(runner, /F<\/kbd> flag/);
  assert.match(runner, /else if \(k === "F"\) setFlagged/);
  assert.match(runner, /W<\/kbd> why/);
  assert.match(runner, /else if \(k === "W" && !isMock\) toggleWhy/);
});

test("admin panel includes Study Rooms management and User Badges / Labels", () => {
  const admin = read("src/app/(site)/admin/AdminClient.tsx");
  const api = read("src/app/api/admin/route.ts");
  assert.match(admin, /Users & Badges/);
  assert.match(admin, /Study Rooms/);
  assert.match(admin, /set_user_label/);
  assert.match(admin, /save_study_room/);
  assert.match(api, /case "set_user_label":/);
  assert.match(api, /case "save_study_room":/);
  assert.match(api, /case "delete_study_room":/);
});

test("profile menu uses separate desktop/mobile refs so mousedown outside check does not kill menu clicks, and centers icons when collapsed", () => {
  const sidebar = read("src/components/AppSidebar.tsx");
  assert.match(sidebar, /desktopProfileRef/);
  assert.match(sidebar, /mobileProfileRef/);
  assert.ok(!sidebar.includes("const profileMenuRef ="), "shared profileMenuRef causes mobile ref overwrite");
  assert.match(sidebar, /fetch\("\/api\/auth\/signout"/);
  assert.match(sidebar, /window\.location\.href = "\/"/);
  assert.match(sidebar, /mx-auto flex h-11 w-11 items-center justify-center/);
});

test("StudyRunner scrolls to top of question card on Next/Prev and fits viewport cleanly", () => {
  const runner = read("src/components/study/StudyRunner.tsx");
  assert.match(runner, /runnerTopRef/);
  assert.match(runner, /window\.scrollTo\(\{ top:/);
  assert.match(runner, /sticky top-16 z-20/);
});

test("collapsed sidebar hides native scrollbar and removes outer pill box border so icons never overlap or clip", () => {
  const sidebar = read("src/components/AppSidebar.tsx");
  const css = read("src/app/globals.css");
  assert.match(sidebar, /no-scrollbar flex-1 overflow-y-auto/);
  assert.match(css, /\.no-scrollbar::-webkit-scrollbar/);
  assert.match(sidebar, /border-2 border-\[#16a34a\] border-b-\[4px\]/);
});
