import type { MetadataRoute } from "next";

const BASE = "https://www.teacherceppee.com";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${BASE}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${BASE}/pricing`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${BASE}/review/cse`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE}/review/let`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE}/coaches`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/data-deletion`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];
}
