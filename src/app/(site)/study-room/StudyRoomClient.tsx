"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import UserBadgePill from "@/components/UserBadgePill";
import LogoMark from "@/components/LogoMark";
import UserAvatar from "@/components/UserAvatar";
import type { StudyRoom, StudyRoomMessage, StudyRoomMute, StudyRoomPostStatus } from "@/lib/types";

export interface StudyRoomClientProps {
  rooms: StudyRoom[];
  initialRoomSlug: string;
  initialMessages: StudyRoomMessage[];
  currentUser: {
    id: string;
    fullName: string;
    isAdmin: boolean;
    userLabel: string | null;
    userBadgeColor: string | null;
  };
}

/** Off / 15s / 30s / 1m / 5m — the presets an admin actually reaches for. */
const COOLDOWN_PRESETS = [0, 15, 30, 60, 300];

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("en-PH", {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatDateHeading(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-PH", {
      month: "short",
      day: "numeric",
    }).toUpperCase();
  } catch {
    return "";
  }
}

function countdownLabel(seconds: number): string {
  if (seconds <= 0) return "";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}

export default function StudyRoomClient({
  rooms,
  initialRoomSlug,
  initialMessages,
  currentUser,
}: StudyRoomClientProps) {
  const [activeSlug, setActiveSlug] = useState<string>(() => {
    const found = rooms.find((r) => r.slug === initialRoomSlug);
    return found ? found.slug : rooms[0]?.slug ?? "";
  });
  const [messages, setMessages] = useState<StudyRoomMessage[]>(initialMessages);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [mobileShowList, setMobileShowList] = useState(false);

  // Moderation: what the server says about MY ability to post here, plus the
  // per-room cooldown the admin set (kept local so the panel edits instantly).
  const [status, setStatus] = useState<StudyRoomPostStatus>({ ok: true });
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [waitLeft, setWaitLeft] = useState(0);
  const [showModPanel, setShowModPanel] = useState(false);
  const [savingCooldown, setSavingCooldown] = useState(false);
  const [mutingUser, setMutingUser] = useState<StudyRoomMessage | null>(null);
  const [muteNote, setMuteNote] = useState("");
  const [muteScope, setMuteScope] = useState<"room" | "all">("room");
  const [muteMinutes, setMuteMinutes] = useState<number>(0);
  const [muting, setMuting] = useState(false);
  // Live mutes, so a mute can always be lifted from the same panel.
  const [mutes, setMutes] = useState<StudyRoomMute[]>([]);
  const [loadingMutes, setLoadingMutes] = useState(false);
  const [unmuting, setUnmuting] = useState<string | null>(null);

  const feedEndRef = useRef<HTMLDivElement>(null);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.slug === activeSlug) ?? rooms[0] ?? null,
    [rooms, activeSlug]
  );

  // Scroll to bottom when messages change
  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeSlug]);

  // Pick the room's saved cooldown up whenever the room changes.
  useEffect(() => {
    setCooldownSeconds(activeRoom?.cooldown_seconds ?? 0);
    setStatus({ ok: true });
    setWaitLeft(0);
    setErrorMsg(null);
    setShowModPanel(false);
  }, [activeRoom?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // A cooldown answer is a countdown, not a dead button: tick it down locally
  // so the composer re-enables itself without waiting for the next poll.
  useEffect(() => {
    if (status.ok || status.code !== "cooldown") {
      setWaitLeft(0);
      return;
    }
    setWaitLeft(Math.max(0, status.retry_after ?? 0));
    const id = setInterval(() => {
      setWaitLeft((s) => {
        if (s <= 1) {
          clearInterval(id);
          setStatus({ ok: true });
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [status]);

  // Load messages when switching room, then poll — but only while the tab is on
  // screen, and slowly once the room goes quiet.
  //
  // A blind 5s interval never stops: a tab left open behind another window polls
  // ~17,280 times a day, and every tick costs two Vercel function invocations
  // (middleware hop + route). That is how a two-user site reached ~400k requests.
  // So: no fetch while hidden, 20s cadence after 2 minutes without a click or a
  // keystroke, and an immediate catch-up fetch the moment the tab comes back.
  useEffect(() => {
    if (!activeRoom) return;
    const roomId = activeRoom.id;
    let cancelled = false;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastActiveAt = Date.now();

    const ACTIVE_MS = 5000;
    const IDLE_MS = 20000;
    const IDLE_AFTER_MS = 2 * 60 * 1000;

    function clearTimer() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }

    function nextDelay() {
      return Date.now() - lastActiveAt < IDLE_AFTER_MS ? ACTIVE_MS : IDLE_MS;
    }

    function schedule() {
      if (cancelled) return;
      clearTimer();
      timer = setTimeout(() => {
        void poll(false);
      }, nextDelay());
    }

    async function poll(showSpinner: boolean) {
      if (cancelled) return;
      // Nobody is looking: let the visibilitychange handler restart the chain.
      if (document.visibilityState !== "visible") return;
      if (inFlight) {
        schedule();
        return;
      }
      inFlight = true;
      if (showSpinner) setLoadingRoom(true);
      try {
        const res = await fetch(`/api/study-room?room_id=${encodeURIComponent(roomId)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          messages?: StudyRoomMessage[];
          status?: StudyRoomPostStatus;
        };
        if (!cancelled && Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
        if (!cancelled && data.status) {
          setStatus(data.status);
          if (typeof data.status.cooldown_seconds === "number") {
            setCooldownSeconds(data.status.cooldown_seconds);
          }
        }
      } catch {
        /* ignore transient poll error */
      } finally {
        inFlight = false;
        if (!cancelled && showSpinner) setLoadingRoom(false);
        schedule();
      }
    }

    function onVisibilityChange() {
      if (cancelled) return;
      if (document.visibilityState === "visible") {
        lastActiveAt = Date.now();
        clearTimer();
        void poll(false);
      } else {
        // Stop the chain entirely; no timer keeps ticking in a hidden tab.
        clearTimer();
      }
    }

    function onActivity() {
      lastActiveAt = Date.now();
    }

    // Fetch immediately on room change
    void poll(true);

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pointerdown", onActivity, { passive: true });
    window.addEventListener("keydown", onActivity, { passive: true });

    return () => {
      cancelled = true;
      clearTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, [activeRoom?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectRoom = (room: StudyRoom) => {
    setActiveSlug(room.slug);
    setMobileShowList(false);
    setErrorMsg(null);
    try {
      window.history.replaceState(null, "", `/study-room?room=${encodeURIComponent(room.slug)}`);
    } catch {
      /* ignore */
    }
  };

  const handleSend = async () => {
    if (!activeRoom) return;
    const text = draft.trim();
    if (!text || sending) return;
    // Never let a click outrun the server's answer.
    if (!status.ok || waitLeft > 0) return;

    setSending(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/study-room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room_id: activeRoom.id, body: text }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        messages?: StudyRoomMessage[];
        status?: StudyRoomPostStatus;
        error?: string;
      };
      if (json.status) setStatus(json.status);
      if (!res.ok) {
        throw new Error(json.error || "Could not send message");
      }
      setDraft("");
      if (Array.isArray(json.messages)) {
        setMessages(json.messages);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: string) => {
    try {
      const res = await fetch("/api/study-room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", message_id: messageId }),
      });
      if (res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      }
    } catch {
      /* ignore */
    }
  };

  const saveCooldown = async (seconds: number) => {
    if (!activeRoom) return;
    const before = cooldownSeconds;
    setCooldownSeconds(seconds);
    setSavingCooldown(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_room_cooldown",
          payload: { room_id: activeRoom.id, cooldown_seconds: seconds },
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not save the cooldown");
    } catch (e) {
      setCooldownSeconds(before);
      setErrorMsg(e instanceof Error ? e.message : "Could not save the cooldown");
    } finally {
      setSavingCooldown(false);
    }
  };

  const submitMute = async () => {
    if (!mutingUser || !activeRoom) return;
    setMuting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mute_study_room_user",
          payload: {
            user_id: mutingUser.user_id,
            room_id: muteScope === "all" ? null : activeRoom.id,
            minutes: muteMinutes > 0 ? muteMinutes : null,
            reason: muteNote.trim() || null,
          },
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not mute that student");
      setMutingUser(null);
      setMuteNote("");
      setMuteMinutes(0);
      setMuteScope("room");
      // Show it landed, and keep the panel's list honest.
      await loadMutes();
      setShowModPanel(true);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not mute that student");
    } finally {
      setMuting(false);
    }
  };

  const loadMutes = async () => {
    if (!currentUser.isAdmin) return;
    setLoadingMutes(true);
    try {
      const res = await fetch("/api/study-room?mutes=1", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { mutes?: StudyRoomMute[] };
      setMutes(Array.isArray(json.mutes) ? json.mutes : []);
    } catch {
      /* ignore */
    } finally {
      setLoadingMutes(false);
    }
  };

  const unmute = async (muteId: string) => {
    setUnmuting(muteId);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unmute_study_room_user", payload: { mute_id: muteId } }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not unmute");
      setMutes((prev) => prev.filter((m) => m.id !== muteId));
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not unmute");
    } finally {
      setUnmuting(null);
    }
  };

  const generalRooms = rooms.filter((r) => r.category === "general" || r.category === "exam");
  const subjectRooms = rooms.filter((r) => r.category === "subject");
  const majorRooms = rooms.filter((r) => r.category === "major");

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.body.toLowerCase().includes(q) ||
        m.display_name.toLowerCase().includes(q) ||
        (m.user_label && m.user_label.toLowerCase().includes(q))
    );
  }, [messages, searchQuery]);

  const renderRoomItem = (room: StudyRoom) => {
    const selected = activeRoom?.id === room.id;
    return (
      <button
        key={room.id}
        type="button"
        onClick={() => handleSelectRoom(room)}
        className={`group flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${
          selected
            ? "border-[#16a34a] bg-[#f0fdf4] shadow-sm"
            : "border-[#d9e6d3] bg-white hover:border-[#16a34a] hover:bg-[#fbfdf9]"
        }`}
      >
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg ${
            selected
              ? "bg-[#16a34a] text-white"
              : room.track === "CSE"
                ? "bg-[#dcfce7] text-[#15803d]"
                : "bg-[#fef9c3] text-[#b45309]"
          }`}
        >
          {room.icon || "💬"}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-sm font-black text-[#16331f]">{room.title}</span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                room.track === "CSE"
                  ? "bg-[#dcfce7] text-[#15803d]"
                  : room.track === "LET"
                    ? "bg-[#fef9c3] text-[#b45309]"
                    : "bg-[#e0f2fe] text-[#0369a1]"
              }`}
            >
              {room.track === "BOTH" ? "ALL" : room.track}
            </span>
          </div>
          {room.subtitle && (
            <p className="mt-0.5 truncate text-xs text-[#5c7863]">{room.subtitle}</p>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
        {/* ================= LEFT COLUMN: CHANNELS / STUDY ROOMS ================= */}
        <div className={`${mobileShowList ? "block" : "hidden lg:block"} space-y-5`}>
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-black text-[#16331f]">Chats</h1>
              <p className="text-xs font-semibold text-[#5c7863]">Your study rooms by exam, subject &amp; major</p>
            </div>
            {currentUser.isAdmin && (
              <Link
                href="/admin"
                className="rounded-xl border border-[#d9e6d3] bg-white px-3 py-1.5 text-xs font-bold text-[#15803d] hover:border-[#16a34a]"
              >
                + Manage rooms
              </Link>
            )}
          </div>

          <div className="max-h-[calc(100vh-250px)] space-y-5 overflow-y-auto pr-1">
            {generalRooms.length > 0 && (
              <div>
                <div className="mb-2 px-1 text-[11px] font-extrabold uppercase tracking-wider text-[#5c7863]">
                  General &amp; Exam Lounges
                </div>
                <div className="space-y-2">{generalRooms.map(renderRoomItem)}</div>
              </div>
            )}

            {subjectRooms.length > 0 && (
              <div>
                <div className="mb-2 px-1 text-[11px] font-extrabold uppercase tracking-wider text-[#5c7863]">
                  Core Subjects
                </div>
                <div className="space-y-2">{subjectRooms.map(renderRoomItem)}</div>
              </div>
            )}

            {majorRooms.length > 0 && (
              <div>
                <div className="mb-2 px-1 text-[11px] font-extrabold uppercase tracking-wider text-[#5c7863]">
                  Majorships
                </div>
                <div className="space-y-2">{majorRooms.map(renderRoomItem)}</div>
              </div>
            )}
          </div>

          {/* Kwentuhan muna? Card (like reference) */}
          <div className="card flex items-center gap-3.5 bg-gradient-to-br from-[#dcfce7] via-[#f0fdf4] to-[#fef9c3] p-4">
            <LogoMark size="md" className="shrink-0 shadow" />
            <div className="min-w-0">
              <div className="text-sm font-black text-[#16331f]">Kwentuhan muna?</div>
              <p className="mt-0.5 text-xs leading-snug text-[#3d5c44]">
                Ask a review question, share a study tip, or encourage fellow takers.
              </p>
            </div>
          </div>
        </div>

        {/* ================= RIGHT COLUMN: ACTIVE CHAT ROOM ================= */}
        <div className="card flex h-[calc(100vh-130px)] min-h-[540px] flex-col overflow-hidden">
          {/* Chat Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d9e6d3] bg-white px-5 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileShowList((s) => !s)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#d9e6d3] bg-[#f6faf4] text-sm font-bold text-[#15803d] lg:hidden"
                title="Switch study room"
              >
                ←
              </button>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#dcfce7] text-xl">
                {activeRoom?.icon || "💬"}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-base font-black text-[#16331f]">
                    {activeRoom?.title || "Study Room"}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#dcfce7] px-2 py-0.5 text-[10px] font-extrabold text-[#15803d]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" />
                    Open room
                  </span>
                  {cooldownSeconds > 0 && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full bg-[#fef9c3] px-2 py-0.5 text-[10px] font-extrabold text-[#b45309]"
                      title="Students must wait this long between their own messages here"
                    >
                      ⏳ {countdownLabel(cooldownSeconds)} cooldown
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-[#5c7863]">
                  {activeRoom?.subtitle || "Every major. Everyone welcome."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {currentUser.isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !showModPanel;
                    setShowModPanel(next);
                    if (next) void loadMutes();
                  }}
                  aria-expanded={showModPanel}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    showModPanel
                      ? "border-[#ca8a04] bg-[#fffbeb] text-[#92400e]"
                      : "border-[#d9e6d3] bg-[#f6faf4] text-[#b45309] hover:border-[#ca8a04]"
                  }`}
                >
                  🛡️ Room rules{mutes.length > 0 ? ` · ${mutes.length} muted` : ""}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSearch((s) => !s)}
                className="rounded-xl border border-[#d9e6d3] bg-[#f6faf4] px-3 py-1.5 text-xs font-bold text-[#3d5c44] hover:border-[#16a34a]"
              >
                🔍 Search
              </button>
              <Link
                href={activeRoom?.track === "CSE" ? "/review/cse" : "/review/let"}
                className="rounded-xl border border-[#d9e6d3] bg-[#f6faf4] px-3 py-1.5 text-xs font-bold text-[#15803d] hover:border-[#16a34a]"
              >
                🗺️ Practice Sets →
              </Link>
            </div>
          </div>

          {/* Admin: cooldown for THIS room. Mutes are on each message (🔇 Mute). */}
          {currentUser.isAdmin && showModPanel && (
            <div className="border-b border-[#f3e3b8] bg-[#fffdf5] px-5 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-[#92400e]">
                    🛡️ Slow-mode cooldown — {activeRoom?.title}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#5c7863]">
                    After a student sends a message here, they wait this long before their next one. Other rooms are
                    unaffected. To silence one student, hover their message and press <strong>🔇 Mute</strong>.
                  </p>
                </div>
                {savingCooldown && (
                  <span className="rounded-full bg-[#fef9c3] px-2.5 py-0.5 text-[10px] font-black uppercase text-[#92400e]">
                    Saving…
                  </span>
                )}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {COOLDOWN_PRESETS.map((s) => {
                  const on = cooldownSeconds === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={savingCooldown}
                      onClick={() => void saveCooldown(s)}
                      aria-pressed={on}
                      className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition disabled:opacity-50 ${
                        on
                          ? "bg-[#16331f] text-white shadow-sm"
                          : "border border-[#f3e3b8] bg-white text-[#92400e] hover:border-[#ca8a04]"
                      }`}
                    >
                      {s === 0 ? "Off" : countdownLabel(s)}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <label htmlFor="custom-cooldown" className="text-[11px] font-bold text-[#5c7863]">
                  Custom (seconds):
                </label>
                <input
                  id="custom-cooldown"
                  type="number"
                  min={0}
                  max={3600}
                  step={5}
                  defaultValue={cooldownSeconds}
                  onBlur={(e) => {
                    const n = Math.min(3600, Math.max(0, Math.round(Number(e.target.value) || 0)));
                    if (n !== cooldownSeconds) void saveCooldown(n);
                  }}
                  className="input-warm w-24 py-1.5 text-xs font-bold"
                />
              </div>

              {/* Every live mute, with the button that ends it. */}
              <div className="mt-4 border-t border-[#f3e3b8] pt-3">
                <div className="mb-2 text-xs font-black uppercase tracking-wider text-[#92400e]">
                  🔇 Muted students ({mutes.length})
                </div>
                {loadingMutes ? (
                  <p className="text-xs text-[#5c7863]">Loading…</p>
                ) : mutes.length === 0 ? (
                  <p className="text-xs text-[#5c7863]">
                    Nobody is muted. Hover a student&apos;s message and press <strong>🔇 Mute</strong> to silence them.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {mutes.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#f3e3b8] bg-white px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-extrabold text-[#16331f]">
                            {m.display_name}
                            <span className="ml-1.5 rounded-full bg-[#fef9c3] px-2 py-0.5 text-[10px] font-bold text-[#92400e]">
                              {m.room_title}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5c7863]">
                            {m.muted_until
                              ? `Until ${new Date(m.muted_until).toLocaleString("en-PH", {
                                  month: "short",
                                  day: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                })}`
                              : "Until you unmute them"}
                            {m.reason ? ` · “${m.reason}”` : ""}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={unmuting === m.id}
                          onClick={() => void unmute(m.id)}
                          className="shrink-0 rounded-lg bg-[#dcfce7] px-2.5 py-1.5 text-xs font-extrabold text-[#15803d] hover:bg-[#bbf7d0] disabled:opacity-50"
                        >
                          {unmuting === m.id ? "Lifting…" : "Unmute"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Search bar if toggled */}
          {showSearch && (
            <div className="border-b border-[#d9e6d3] bg-[#f6faf4] px-5 py-2.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages, names, or badges (e.g., Coach, Topnotcher)..."
                className="input-warm py-2 text-xs"
              />
            </div>
          )}

          {/* Chat Message Feed */}
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {loadingRoom && messages.length === 0 ? (
              <div className="space-y-3 py-6">
                <div className="skeleton h-14 w-2/3 rounded-2xl" />
                <div className="skeleton h-14 w-1/2 rounded-2xl" />
                <div className="skeleton ml-auto h-14 w-1/2 rounded-2xl" />
              </div>
            ) : filteredMessages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                <div className="mb-3 text-4xl">{activeRoom?.icon || "💬"}</div>
                <h3 className="text-base font-black text-[#16331f]">
                  {searchQuery ? "No matching messages" : `Welcome to ${activeRoom?.title}`}
                </h3>
                <p className="mt-1 max-w-sm text-xs text-[#5c7863]">
                  {searchQuery
                    ? "Try a different keyword."
                    : "Start the conversation! Ask a question about an item, share your review routine, or say hi to fellow reviewees."}
                </p>
              </div>
            ) : (
              filteredMessages.map((msg, idx) => {
                const prev = idx > 0 ? filteredMessages[idx - 1] : null;
                const dateLabel = formatDateHeading(msg.created_at);
                const prevDateLabel = prev ? formatDateHeading(prev.created_at) : null;
                const showDate = dateLabel && dateLabel !== prevDateLabel;

                return (
                  <div key={msg.id}>
                    {showDate && (
                      <div className="my-4 flex items-center justify-center">
                        <span className="rounded-full border border-[#d9e6d3] bg-[#f6faf4] px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#5c7863]">
                          {dateLabel}
                        </span>
                      </div>
                    )}

                    <div className="group flex items-start gap-3">
                      <UserAvatar
                        src={msg.avatar_url}
                        name={msg.display_name}
                        userId={msg.user_id}
                        size={36}
                        className="mt-0.5 shadow-sm"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <span className="text-xs font-extrabold text-[#16331f]">
                            {msg.display_name}
                          </span>
                          {msg.is_me && (
                            <span className="rounded bg-[#dcfce7] px-1.5 py-0.5 text-[10px] font-black uppercase text-[#15803d]">
                              you
                            </span>
                          )}
                          <UserBadgePill
                            label={msg.user_label}
                            color={msg.user_badge_color}
                            isAdmin={msg.is_admin}
                            size="xs"
                          />
                          <span className="text-[11px] font-semibold text-[#94a896]">
                            {formatTime(msg.created_at)}
                          </span>
                          {currentUser.isAdmin && !msg.is_me && !msg.is_admin && (
                            <button
                              type="button"
                              onClick={() => {
                                setMutingUser(msg);
                                setMuteNote("");
                                setMuteMinutes(0);
                                setMuteScope("room");
                              }}
                              className="hidden text-[10px] font-bold text-[#b45309] hover:underline group-hover:inline"
                              title={`Mute ${msg.display_name} in this room`}
                            >
                              🔇 Mute
                            </button>
                          )}
                          {(msg.is_me || currentUser.isAdmin) && (
                            <button
                              type="button"
                              onClick={() => handleDelete(msg.id)}
                              className="hidden text-[10px] font-bold text-[#991b1b] hover:underline group-hover:inline"
                              title="Delete message"
                            >
                              Delete
                            </button>
                          )}
                        </div>

                        <div
                          className={`inline-block max-w-2xl whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            msg.is_me
                              ? "border border-[#86efac] bg-[#f0fdf4] text-[#16331f]"
                              : msg.is_admin || msg.user_label
                                ? "border border-[#fde68a] bg-[#fffdf2] text-[#16331f]"
                                : "border border-[#d9e6d3] bg-[#f6faf4] text-[#16331f]"
                          }`}
                        >
                          {msg.body}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Chat Composer Footer */}
          <div className="border-t border-[#d9e6d3] bg-white p-4">
            {errorMsg && (
              <div className="mb-2 rounded-xl bg-[#fee2e2] px-3 py-1.5 text-xs font-bold text-[#991b1b]">
                {errorMsg}
              </div>
            )}

            {/* Muted: say it plainly and replace the box, don't just grey it out. */}
            {status.code === "muted" ? (
              <div className="flex items-start gap-3 rounded-2xl border-2 border-[#fecaca] bg-[#fef2f2] px-4 py-3">
                <span className="text-xl">🔇</span>
                <div className="min-w-0">
                  <div className="text-sm font-black text-[#991b1b]">
                    You are muted in this room
                  </div>
                  <p className="mt-0.5 text-xs text-[#7f1d1d]">
                    {status.muted_until
                      ? `You can post again on ${new Date(status.muted_until).toLocaleString("en-PH", {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}.`
                      : "An admin muted you here. Message a coach or admin to ask why."}
                    {status.reason ? ` Reason: “${status.reason}”` : ""}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {waitLeft > 0 && (
                  <div className="mb-2 flex items-center gap-2 rounded-xl border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-xs font-bold text-[#92400e]">
                    <span>⏳</span>
                    <span>
                      Cooldown — you can send again in <strong>{countdownLabel(waitLeft)}</strong>.
                    </span>
                  </div>
                )}
                <div className="flex items-end gap-2.5">
                  <textarea
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={
                      waitLeft > 0
                        ? `Wait ${countdownLabel(waitLeft)} before your next message…`
                        : `Message ${activeRoom?.title || "Study Room"}...`
                    }
                    className="input-warm min-h-[44px] flex-1 resize-none py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    disabled={sending || !draft.trim() || waitLeft > 0}
                    onClick={handleSend}
                    className="btn-primary h-11 shrink-0 px-5 text-sm font-extrabold disabled:opacity-50"
                  >
                    {sending ? "Sending…" : waitLeft > 0 ? `⏳ ${countdownLabel(waitLeft)}` : "Send →"}
                  </button>
                </div>
              </>
            )}

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5c7863]">
              <span>
                Shift + Enter for a new line · Keep it kind and study-related.
                {cooldownSeconds > 0 && ` · ⏳ One message every ${countdownLabel(cooldownSeconds)} here.`}
              </span>
              {(currentUser.userLabel || currentUser.isAdmin) && (
                <span className="flex items-center gap-1.5">
                  <span>Posting with badge:</span>
                  <UserBadgePill
                    label={currentUser.userLabel}
                    color={currentUser.userBadgeColor}
                    isAdmin={currentUser.isAdmin}
                    size="xs"
                  />
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Admin: mute one student */}
      {mutingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border-2 border-[#f3e3b8] bg-white p-5 shadow-2xl">
            <div className="mb-1 flex items-center gap-2">
              <span className="text-xl">🔇</span>
              <h3 className="text-base font-black text-[#16331f]">
                Mute {mutingUser.display_name}
              </h3>
            </div>
            <p className="mb-4 text-xs text-[#5c7863]">
              They will not be able to post while the mute lasts. They can still read every room.
            </p>

            <div className="mb-3">
              <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#5c7863]">
                Where
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMuteScope("room")}
                  aria-pressed={muteScope === "room"}
                  className={`rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                    muteScope === "room"
                      ? "bg-[#16331f] text-white"
                      : "border border-[#d9e6d3] bg-white text-[#3d5c44]"
                  }`}
                >
                  This room only
                </button>
                <button
                  type="button"
                  onClick={() => setMuteScope("all")}
                  aria-pressed={muteScope === "all"}
                  className={`rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                    muteScope === "all"
                      ? "bg-[#16331f] text-white"
                      : "border border-[#d9e6d3] bg-white text-[#3d5c44]"
                  }`}
                >
                  Every room
                </button>
              </div>
            </div>

            <div className="mb-3">
              <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#5c7863]">
                How long
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { v: 0, label: "Until I unmute" },
                  { v: 10, label: "10 min" },
                  { v: 60, label: "1 hour" },
                  { v: 1440, label: "1 day" },
                ].map((o) => (
                  <button
                    key={o.v}
                    type="button"
                    onClick={() => setMuteMinutes(o.v)}
                    aria-pressed={muteMinutes === o.v}
                    className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                      muteMinutes === o.v
                        ? "bg-[#16331f] text-white"
                        : "border border-[#d9e6d3] bg-white text-[#3d5c44]"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-4">
              <label
                htmlFor="mute-reason"
                className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider text-[#5c7863]"
              >
                Reason (shown to the student)
              </label>
              <input
                id="mute-reason"
                className="input-warm text-xs"
                value={muteNote}
                onChange={(e) => setMuteNote(e.target.value)}
                placeholder="e.g. Spamming the room — please keep it study-related."
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMutingUser(null)}
                className="flex-1 rounded-xl border border-[#d9e6d3] px-4 py-2.5 text-xs font-bold text-[#5c7863]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={muting}
                onClick={() => void submitMute()}
                className="flex-1 rounded-xl bg-[#991b1b] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#7f1d1d] disabled:opacity-50"
              >
                {muting ? "Muting…" : "🔇 Mute"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
