"use client";

import { useEffect, useState } from "react";
import { applyTheme, currentTheme } from "@/lib/theme";

/**
 * Sun/moon switch. The state lives on <html class="dark"> so server-rendered
 * markup and client components never disagree; the choice is written to a
 * domain-wide cookie + localStorage (applyTheme) and, quietly, to the account so
 * the next device opens in the same mode.
 */
export default function ThemeToggle({ className = "" }: { className?: string }) {
  const [dark, setDark] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setDark(currentTheme() === "dark");
    setReady(true);
  }, []);

  function toggle() {
    const next = currentTheme() !== "dark";
    applyTheme(next);
    setDark(next);

    // Best effort: signed-out visitors get a 401, which is fine.
    void fetch("/api/profile/theme", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: next ? "dark" : "light" }),
    }).catch(() => {});
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark}
      title={dark ? "Light mode" : "Dark mode"}
      className={`flex h-10 w-10 items-center justify-center rounded-xl border border-[#d9e6d3] bg-white text-[#3d5c44] transition hover:border-[#d4af37] hover:text-[#16331f] ${className}`}
    >
      {ready && dark ? (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
        </svg>
      ) : (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.6 6.6 0 0 0 9.8 9.8Z" />
        </svg>
      )}
    </button>
  );
}
