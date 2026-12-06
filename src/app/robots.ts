import type { MetadataRoute } from "next";

// Robots that hoover up content for a model's training set, or for a competitor's
// content library, are the ones that cost CPU without ever buying a pass. Named one
// by one because a bare "*" rule has to stay permissive for Search and Facebook.
const NO_CRAWL = [
  "GPTBot",
  "ChatGPT-User",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-Web",
  "anthropic-ai",
  "CCBot",
  "Bytespider",
  "PerplexityBot",
  "Amazonbot",
  "Applebot-Extended",
  "meta-externalagent",
  "Diffbot",
  "ImagesiftBot",
  "omgili",
  "YouBot",
  "SemrushBot",
  "AhrefsBot",
  "MJ12bot",
  "DotBot",
  "PetalBot",
  "BLEXBot",
];

/** Public pages only — the reviewer itself needs a pass, so indexing it is noise. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/api/", "/dashboard", "/payment/", "/study/", "/exam/", "/lesson/"],
      },
      { userAgent: NO_CRAWL, disallow: "/" },
    ],
    sitemap: "https://www.teacherceppee.com/sitemap.xml",
    host: "https://www.teacherceppee.com",
  };
}
