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
 * Per-IP burst guard, used for the scrapers that do look like a browser.
 *
 * A real student browsing the reviewer opens a page every few seconds at most,
 * and a page view is one request (assets are static and not counted here). 120
 * requests in a rolling minute is far above any human and far below what a
 * mirroring crawler does. The state lives in the function instance, so it is a
 * heuristic rather than a ledger — which is enough: it turns a scraper's CPU
 * burn into a 429 that costs ~1ms instead of a 19ms render.
 */
const WINDOW_MS = 60_000;
const LIMIT_PER_WINDOW = 120;
const MAX_BUCKETS = 10_000;

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function isBurst(ip: string, now: number = Date.now()): boolean {
  if (!ip) return false;
  const bucket = buckets.get(ip);

  if (!bucket || now >= bucket.resetAt) {
    if (buckets.size >= MAX_BUCKETS) {
      for (const [key, value] of buckets) {
        if (now >= value.resetAt) buckets.delete(key);
      }
      // Still full of live buckets: drop the oldest insertion and move on.
      if (buckets.size >= MAX_BUCKETS) {
        const oldest = buckets.keys().next().value;
        if (oldest !== undefined) buckets.delete(oldest);
      }
    }
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }

  bucket.count += 1;
  return bucket.count > LIMIT_PER_WINDOW;
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return headers.get("x-real-ip")?.trim() ?? "";
}
