/**
 * Dark mode is class-based: `<html class="dark">`.
 *
 * The choice is stored twice on purpose:
 *  - a cookie on the whole `teacherceppee.com` domain, so the inline script in
 *    layout.tsx can decide before the first paint and so a jump between
 *    `teacherceppee.com` and `www.teacherceppee.com` does not look like a reset;
 *  - localStorage as a fallback where cookies are unwritable.
 *
 * It is also stored on the account (`profiles.theme`), which is what makes the
 * choice follow a student to another phone or laptop — see ThemeSync.
 *
 * Keep this module free of React so the root layout (a server component) can
 * import the script string.
 */
export const THEME_STORAGE_KEY = "ceppee-theme";
export const THEME_COOKIE = "ceppee-theme";

/** Runs before the first paint. Cookie → localStorage → OS preference. */
export const THEME_SCRIPT = `(function(){try{
var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(dark|light)/);
var s=m?m[1]:null;
if(!s){try{s=localStorage.getItem("${THEME_STORAGE_KEY}")}catch(e){}}
var d=s?s==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;
var el=document.documentElement;
el.classList.toggle("dark",d);
el.style.colorScheme=d?"dark":"light";
}catch(_){}})();`;

function cookieDomain(): string {
  const host = window.location.hostname;
  // One cookie for both the apex and www: a visitor who lands on the non-www
  // host used to see the theme "reset" because nothing was shared between them.
  return host === "teacherceppee.com" || host.endsWith(".teacherceppee.com")
    ? "; domain=.teacherceppee.com"
    : "";
}

/** What this browser is showing right now. */
export function currentTheme(): "dark" | "light" {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/** True when the visitor has made an explicit choice in this browser. */
export function hasStoredTheme(): boolean {
  if (new RegExp(`(?:^|; )${THEME_COOKIE}=(?:dark|light)`).test(document.cookie)) return true;
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/** Apply a theme everywhere a reload would look: the class, the cookie, storage. */
export function applyTheme(dark: boolean) {
  const el = document.documentElement;
  el.classList.toggle("dark", dark);
  el.style.colorScheme = dark ? "dark" : "light";
  const value = dark ? "dark" : "light";
  document.cookie = `${THEME_COOKIE}=${value}; path=/; max-age=31536000; SameSite=Lax${cookieDomain()}`;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, value);
  } catch {
    /* private mode — the cookie and the class still apply */
  }
}
