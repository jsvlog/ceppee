"use client";

import { useEffect } from "react";
import { applyTheme, currentTheme, hasStoredTheme } from "@/lib/theme";

/**
 * Keeps the browser and the account in step, once per page load.
 *
 *  - Fresh browser / cleared storage: the account's choice wins, so a student
 *    who set dark mode on their phone opens dark on the laptop.
 *  - This browser already has a choice: it is pushed up to the account instead,
 *    which is what the visitor expects after they just clicked the toggle.
 *
 * Signed-out visitors get a 401 and nothing happens.
 */
export default function ThemeSync() {
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch("/api/profile/theme", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { theme?: "light" | "dark" | null };
        if (cancelled || (data.theme !== "dark" && data.theme !== "light")) return;

        if (!hasStoredTheme()) {
          if (currentTheme() !== data.theme) applyTheme(data.theme === "dark");
          return;
        }
        if (currentTheme() !== data.theme) {
          await fetch("/api/profile/theme", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ theme: currentTheme() }),
          });
        }
      } catch {
        /* offline or signed out — the cookie already decided the theme */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
