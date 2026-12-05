const SITE_BASE = "https://ebrahim-ead.github.io/ead/";
const SEARCH_PREFIX = "window.SITE_SEARCH=";

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);
}

function renderTextBlocks(value) {
  const blocks = String(value || "").trim().split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  return blocks.map((block) => {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    if (lines.length && lines.every((line) => /^(?:[-*•])\s+/.test(line))) {
      return `<ul>\n${lines.map((line) => `  <li>${escapeHtml(line.replace(/^(?:[-*•])\s+/, ""))}</li>`).join("\n")}\n</ul>`;
    }
    if (lines.length && lines.every((line) => /^\d+[.)]\s+/.test(line))) {
      return `<ol>\n${lines.map((line) => `  <li>${escapeHtml(line.replace(/^\d+[.)]\s+/, ""))}</li>`).join("\n")}\n</ol>`;
    }
    return `<p>${lines.map(escapeHtml).join("<br>")}</p>`;
  }).join("\n  ");
}

function articleBody(article) {
  const parts = [renderTextBlocks(article.introduction)];
  article.sections.forEach((section) => {
    parts.push(`<h2>${escapeHtml(section.heading)}</h2>`);
    parts.push(renderTextBlocks(section.body));
  });
  if (article.conclusion) {
    parts.push(`<div class="article-conclusion">\n  ${renderTextBlocks(article.conclusion)}\n</div>`);
  }
  if (article.references.length) {
    const refs = article.references.map((ref) => `  <li><a href="${escapeHtml(ref.url)}" target="_blank" rel="noopener noreferrer nofollow">${escapeHtml(ref.title)}</a></li>`).join("\n");
    parts.push([
      '<section class="article-refs">',
      '  <h2 class="article-refs-title">তথ্যসূত্র ও আরও পড়ুন</h2>',
      '  <ol class="article-refs-list">', refs, '  </ol>',
      '  <p class="article-refs-note">প্রতিটি উৎসের বক্তব্য মূল প্রকাশনা বা নির্ভরযোগ্য সংস্করণের সঙ্গে মিলিয়ে দেখুন।</p>',
      '</section>',
    ].join("\n"));
  }
  parts.push('<p class="article-refs-note">সূত্র ও সংশোধনী-মানদণ্ড জানতে <a href="policy.html">উৎস ও সংশোধন নীতি</a> দেখুন অথবা <a href="ask.html?topic=correction">সংশোধনী পাঠান</a>।</p>');
  return `\n  ${parts.filter(Boolean).join("\n\n  ")}\n`;
}

function replaceFirst(source, pattern, replacement, name) {
  if (!pattern.test(source)) throw new Error(`টেমপ্লেটে ${name} খুঁজে পাওয়া যায়নি।`);
  return source.replace(pattern, replacement);
}

function replaceMeta(source, attribute, name, value) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`<meta\\s+${attribute}="${escapedName}"\\s+content="[^"]*"\\s*>`, "i");
  return replaceFirst(source, pattern, `<meta ${attribute}="${name}" content="${escapeHtml(value)}">`, `${attribute}=${name}`);
}

function buildJsonLd(article, url) {
  const primary = article.kind === "article"
    ? {
        "@type": "Article",
        headline: article.title,
        description: article.excerpt,
        url,
        inLanguage: "bn",
        image: `${SITE_BASE}assets/og-cover.jpg`,
        author: { "@type": "Person", name: "Ebrahim Ead", url: SITE_BASE },
        publisher: { "@type": "Person", name: "Ebrahim Ead", url: SITE_BASE },
      }
    : { "@type": "WebPage", name: article.title, description: article.excerpt, url, inLanguage: "bn" };
  const graph = [primary, {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "হোম", item: SITE_BASE },
      { "@type": "ListItem", position: 2, name: article.kind === "article" ? "প্রবন্ধ" : "পৃষ্ঠা", item: `${SITE_BASE}${article.kind === "article" ? "atheism.html" : "index.html"}` },
      { "@type": "ListItem", position: 3, name: article.title, item: url },
    ],
  }];
  const serialized = JSON.stringify({ "@context": "https://schema.org", "@graph": graph })
    .replace(/[<>&\u2028\u2029]/g, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `<script type="application/ld+json" id="ead-schema">${serialized}</script>`;
}

export function renderArticleHtml(template, article) {
  const url = `${SITE_BASE}${article.slug}.html`;
  let html = template;
  html = replaceFirst(html, /<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(article.title)} — Ebrahim Ead</title>`, "title");
  html = replaceMeta(html, "name", "description", article.excerpt);
  html = replaceMeta(html, "property", "og:type", article.kind === "article" ? "article" : "website");
  html = replaceMeta(html, "property", "og:title", `${article.title} — Ebrahim Ead`);
  html = replaceMeta(html, "property", "og:url", url);
  html = replaceMeta(html, "property", "og:description", article.excerpt);
  html = replaceMeta(html, "name", "twitter:title", `${article.title} — Ebrahim Ead`);
  html = replaceMeta(html, "name", "twitter:description", article.excerpt);
  html = replaceFirst(html, /<link\s+rel="canonical"\s+href="[^"]*"\s*>/i, `<link rel="canonical" href="${escapeHtml(url)}">`, "canonical");
  html = replaceFirst(html, /<span class="article-kicker">[\s\S]*?<\/span>/i,
    `<span class="article-kicker">${article.kind === "article" ? "নিজস্ব প্রবন্ধ" : "তথ্যপাতা"} <i>·</i> ${escapeHtml(article.category)}</span>`, "article kicker");

  const headingSection = html.indexOf('<section class="article-heading"');
  const h1Start = headingSection >= 0 ? html.indexOf("<h1", headingSection) : -1;
  const h1End = h1Start >= 0 ? html.indexOf("</h1>", h1Start) : -1;
  if (h1Start < 0 || h1End < 0) throw new Error("টেমপ্লেটে article h1 খুঁজে পাওয়া যায়নি।");
  html = html.slice(0, h1Start) + `<h1>${escapeHtml(article.title)}</h1>` + html.slice(h1End + 5);

  html = replaceFirst(html, /<p class="article-subtitle">[\s\S]*?<\/p>/i,
    `<p class="article-subtitle">${escapeHtml(article.subtitle || article.excerpt)}</p>`, "article subtitle");
  html = replaceFirst(html, /<div class="article-meta">[\s\S]*?<\/div>/i,
    `<div class="article-meta"><span>Ebrahim Ead</span><span>${article.kind === "article" ? "নিজস্ব প্রবন্ধ" : "তথ্যপাতা"} · ${escapeHtml(article.category)}</span></div>`, "article meta");

  const bodyOpen = /<article class="prose article-body" lang="bn">/i.exec(html);
  if (!bodyOpen) throw new Error("টেমপ্লেটে article-body খুঁজে পাওয়া যায়নি।");
  const contentStart = bodyOpen.index + bodyOpen[0].length;
  const contentEnd = html.indexOf("</article>", contentStart);
  if (contentEnd < 0) throw new Error("টেমপ্লেটের article-body অসম্পূর্ণ।");
  html = html.slice(0, contentStart) + articleBody(article) + html.slice(contentEnd);

  if (article.kind === "page") {
    html = html.replace('<a href="atheism.html" class="on" aria-current="page">', '<a href="atheism.html">');
    html = html.replace('<a class="article-back" href="atheism.html">', '<a class="article-back" href="index.html">');
    html = html.replace("সব প্রবন্ধ", "হোমে ফিরুন");
    html = html.replace('<a href="atheism.html">নিজস্ব প্রবন্ধের বিভাগে ফিরুন <b aria-hidden="true">→</b></a>', '<a href="index.html">হোম পাতায় ফিরুন <b aria-hidden="true">→</b></a>');
  }

  const jsonLd = buildJsonLd(article, url);
  html = replaceFirst(html, /<script type="application\/ld\+json" id="ead-schema">[\s\S]*?<\/script>/i, jsonLd, "JSON-LD");
  return html;
}

export function renderArticleCard(article) {
  if (article.kind !== "article") return "";
  return `<article class="article-card rv"><a class="article-card-link" href="${escapeHtml(article.slug)}.html"><span class="article-card-kicker">নিজস্ব প্রবন্ধ · ${escapeHtml(article.category)}</span><h3>${escapeHtml(article.title)}</h3>${article.subtitle ? `<p class="article-card-subtitle">${escapeHtml(article.subtitle)}</p>` : ""}<p class="article-card-excerpt">${escapeHtml(article.excerpt)}</p><span class="article-card-more">সম্পূর্ণ প্রবন্ধ পড়ুন <b aria-hidden="true">→</b></span></a></article>`;
}

function cardMatchesSlug(card, slug) {
  const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`href="${escaped}\\.html(?:[?#][^"]*)?"`).test(card);
}

export function updateArticleListing(source, article) {
  const cards = [...source.matchAll(/<article\b[^>]*class="[^"]*\barticle-card\b[^"]*"[^>]*>[\s\S]*?<\/article>/gi)];
  const existing = cards.find((match) => cardMatchesSlug(match[0], article.slug));
  const card = renderArticleCard(article);
  if (existing) {
    return source.slice(0, existing.index) + card + source.slice(existing.index + existing[0].length);
  }
  if (!card) return source;
  const marker = '<div class="article-list-grid">';
  if (!source.includes(marker)) throw new Error("প্রবন্ধ তালিকার article-list-grid পাওয়া যায়নি।");
  return source.replace(marker, marker + card);
}

function normalizeSearch(value) {
  return String(value || "").normalize("NFC").toLowerCase()
    .replace(/[\u09c0\u09c2\u09bc\u09df\u09ce\u200c\u200d]/g, (ch) => ({
      "\u09c0": "\u09bf", "\u09c2": "\u09c1", "\u09bc": "", "\u09df": "\u09af",
      "\u09ce": "\u09a4", "\u200c": "", "\u200d": "",
    })[ch]);
}

export function updateSearchIndex(source, article) {
  const assignment = source.indexOf(SEARCH_PREFIX);
  const arrayStart = assignment >= 0 ? source.indexOf("[", assignment + SEARCH_PREFIX.length) : -1;
  const arrayEnd = source.lastIndexOf("];");
  if (assignment < 0 || arrayStart < 0 || arrayEnd < arrayStart) throw new Error("সার্চ সূচির JavaScript ফরম্যাট বোঝা যায়নি।");
  const rows = JSON.parse(source.slice(arrayStart, arrayEnd + 1));
  const url = `${article.slug}.html`;
  const row = {
    t: "page",
    u: url,
    n: article.title,
    d: article.excerpt.slice(0, 140),
    k: normalizeSearch(`${article.title} ${article.category} ${article.subtitle} ${article.excerpt} ${article.introduction}`).slice(0, 480),
  };
  const prior = rows.findIndex((item) => item && item.t === "page" && item.u === url);
  if (prior >= 0) rows[prior] = row;
  else {
    const firstNonPage = rows.findIndex((item) => !item || item.t !== "page");
    rows.splice(firstNonPage < 0 ? rows.length : firstNonPage, 0, row);
  }
  const payload = JSON.stringify(rows);
  return source.slice(0, arrayStart) + payload + source.slice(arrayEnd + 1);
}

function sitemapLoc(block) {
  const match = /<loc>([^<]+)<\/loc>/i.exec(block);
  return match ? match[1] : "";
}

export function updateSitemap(source, article) {
  const url = `${SITE_BASE}${article.slug}.html`;
  const blocks = [...source.matchAll(/<url>[\s\S]*?<\/url>/gi)].map((match) => match[0]);
  const replacement = `  <url><loc>${escapeHtml(url)}</loc><changefreq>monthly</changefreq><priority>${article.kind === "article" ? "0.7" : "0.6"}</priority></url>`;
  const existing = blocks.findIndex((block) => sitemapLoc(block) === url);
  if (existing >= 0) blocks[existing] = replacement;
  else blocks.push(replacement);
  blocks.sort((a, b) => sitemapLoc(a).localeCompare(sitemapLoc(b)));
  const open = source.indexOf("<urlset");
  const openEnd = open >= 0 ? source.indexOf(">", open) : -1;
  if (openEnd < 0 || !source.includes("</urlset>")) throw new Error("sitemap.xml-এর urlset কাঠামো পাওয়া যায়নি।");
  return `${source.slice(0, openEnd + 1)}\n${blocks.join("\n")}\n</urlset>\n`;
}

export function bumpShellVersion(source) {
  const match = /var\s+SHELL_VERSION\s*=\s*'v(\d+)'/.exec(source);
  if (!match) throw new Error("sw.js-এ SHELL_VERSION খুঁজে পাওয়া যায়নি।");
  const next = Number(match[1]) + 1;
  return source.replace(match[0], `var SHELL_VERSION = 'v${next}'`);
}

export function buildSiteChanges(files, article) {
  const changes = {
    [`${article.slug}.html`]: renderArticleHtml(files.template, article),
    [`content/admin-articles/${article.slug}.json`]: `${JSON.stringify(article, null, 2)}\n`,
    "atheism.html": updateArticleListing(files.atheism, article),
    "sitemap.xml": updateSitemap(files.sitemap, article),
    "assets/search-index.js": updateSearchIndex(files.searchIndex, article),
    "sw.js": bumpShellVersion(files.sw),
  };
  return changes;
}
