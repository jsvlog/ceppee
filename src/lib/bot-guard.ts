/**
 * Who is allowed to burn a function invocation.
 *
 * A crawler that mirrors the whole site every minute is indistinguishable, from
 * the server's point of view, from a thousand users — but it earns nothing. The
 * cheap defence is here, in the proxy, before any page renders: a known scraper
 * gets a 403 and never reaches a Server Component.
 *
 * Googlebot, Bingbot, Applebot and DuckDuckBot are deliberately absent — real
 * search engines are the one kind of crawler that pays for itself. Anything that
 * IS listed can be removed by deleting its entry; the rate guard below still
 * catches a polite-looking scraper.
 */

const SCRAPER_UA = [
  // AI training / answer engines
  "bytespider",
  "gptbot",
  "chatgpt-user",
  "oai-searchbot",
  "claudebot",
  "claude-web",
  "anthropic-ai",
  "ccbot",
  "perplexitybot",
  "amazonbot",
  "applebot-extended",
  "meta-externalagent",
  "meta-externalfetcher",
  "diffbot",
  "imagesiftbot",
  "omgili",
  "youbot",
  "timpibot",
  // SEO suites — they crawl for their own reports, not your customers
  "semrushbot",
  "ahrefsbot",
  "mj12bot",
  "dotbot",
  "petalbot",
  "blexbot",
  "serpstatbot",
  "dataforseobot",
  "screaming frog",
  // raw scripts and headless browsers
  "headlesschrome",
  "phantomjs",
  "selenium",
  "scrapy",
  "python-requests",
  "python-urllib",
  "go-http-client",
  "node-fetch",
  "libwww-perl",
];

/**
 * A request with no User-Agent at all is a script. Browsers always send one.
 */
export function isScraper(userAgent: string | null): boolean {
  if (!userAgent || userAgent.trim() === "") return true;
  const ua = userAgent.toLowerCase();
  return SCRAPER_UA.some((needle) => ua.includes(needle));
}

/**
 * Per-IP budgets, used for the scrapers that do look like a browser.
 *
 * A real student opens a page every few seconds at most, and a page view is one
 * request (static assets never reach here). A mirroring crawler paces itself just
 * under any single-minute limit — one content page every two or three seconds, all
 * day — which is why the hourly budget matters more than the burst one. The state
 * lives in the function instance, so it is a heuristic rather than a ledger: enough
 * to turn a scraper's CPU burn into a 429 that costs ~1 ms instead of a ~19 ms
 * render.
 */
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

const BURST_LIMIT = 120; // page requests per minute, any client
const ANON_HOUR_LIMIT = 240; // per hour, client with no session cookie
const AUTH_HOUR_LIMIT = 2000; // per hour, signed in — a student reading a whole book
const REPORT_AT = 60; // log the offending user agent once, when it crosses this

const MAX_BUCKETS = 20_000;

type Bucket = { count: number; resetAt: number };

function prune(map: Map<string, Bucket>, now: number) {
  if (map.size < MAX_BUCKETS) return;
  for (const [key, value] of map) {
    if (now >= value.resetAt) map.delete(key);
  }
  if (map.size >= MAX_BUCKETS) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

/** Count this request in a fixed window, returning the running count. */
function bump(map: Map<string, Bucket>, key: string, now: number, windowMs: number): number {
  const bucket = map.get(key);
  if (!bucket || now >= bucket.resetAt) {
    prune(map, now);
    map.set(key, { count: 1, resetAt: now + windowMs });
    return 1;
  }
  bucket.count += 1;
  return bucket.count;
}

const burstBuckets = new Map<string, Bucket>();
const hourBuckets = new Map<string, Bucket>();

export function isBurst(ip: string, now: number = Date.now()): boolean {
  if (!ip) return false;
  return bump(burstBuckets, ip, now, MINUTE_MS) > BURST_LIMIT;
}

export type PageBudget = { over: boolean; count: number; report: boolean };

/**
 * Hourly page budget. `authenticated` is true when the request carries a Supabase
 * session cookie — the people who pay get the generous limit.
 */
export function pageBudget(ip: string, authenticated: boolean, now: number = Date.now()): PageBudget {
  if (!ip) return { over: false, count: 0, report: false };
  const key = `${authenticated ? "a" : "n"}:${ip}`;
  const count = bump(hourBuckets, key, now, HOUR_MS);
  const limit = authenticated ? AUTH_HOUR_LIMIT : ANON_HOUR_LIMIT;
  return { over: count > limit, count, report: count === REPORT_AT };
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return headers.get("x-real-ip")?.trim() ?? "";
}

/** True when the visitor carries a Supabase session cookie. */
export function hasSessionCookie(cookies: { name: string }[]): boolean {
  return cookies.some((c) => c.name.startsWith("sb-"));
}
