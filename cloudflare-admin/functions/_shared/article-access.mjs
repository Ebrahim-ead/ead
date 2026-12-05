import { getPublishedContent } from "./content-store.mjs";

const STATIC_ARTICLE_SLUGS = new Set([
  "universe-infinite",
  "ithna-ashari-shia-aqeedah",
  "abu-tahir-al-jannabi",
  "bible-alcohol",
  "jesus-bible-quran",
  "bible-science-analysis",
  "muslim-inventions",
  "islam-spread-history",
  "quran-compilation-history",
  "four-pillars-logic",
  "logic",
  "quran-science",
  "contingency-argument",
  "filistin-tarihi",
  "filistin-dharma-gurutto",
  "makkah-1979",
]);

const SCHEDULED_STATIC_ARTICLES = new Map([
  ["universe-infinite", "2026-12-05T12:00:00+06:00"],
  ["ithna-ashari-shia-aqeedah", "2026-11-29T21:00:00+06:00"],
  ["abu-tahir-al-jannabi", "2026-11-24T21:00:00+06:00"],
]);

export function isStaticArticleAvailable(slug, now = Date.now()) {
  if (!STATIC_ARTICLE_SLUGS.has(slug)) return false;
  const publishAt = SCHEDULED_STATIC_ARTICLES.get(slug);
  return !publishAt || now >= Date.parse(publishAt);
}

export async function isPublicArticle(env, slug) {
  if (STATIC_ARTICLE_SLUGS.has(slug)) return isStaticArticleAvailable(slug);
  const record = await getPublishedContent(env, slug);
  return record?.kind === "article" && record.status === "published";
}

export function isStaticArticleSlug(slug) {
  return STATIC_ARTICLE_SLUGS.has(slug);
}
