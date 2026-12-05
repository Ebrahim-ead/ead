#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateArticle } from '../cloudflare-admin/functions/_shared/article.mjs';
import {
  buildSiteChanges,
  renderArticleHtml,
  updateArticleListing,
  updateSearchIndex,
  updateSitemap,
} from '../cloudflare-admin/functions/_shared/site-builder.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const source = {
  template: read('contingency-argument.html'),
  atheism: read('atheism.html'),
  sitemap: read('sitemap.xml'),
  searchIndex: read('assets/search-index.js'),
  sw: read('sw.js'),
};
const fixture = {
  kind: 'article',
  slug: 'admin-test-article',
  title: 'নতুন প্রবন্ধ <script>alert(1)</script>',
  category: 'দর্শন',
  subtitle: 'সংক্ষিপ্ত উপশিরোনাম',
  excerpt: 'এই প্রবন্ধের সংক্ষিপ্ত পরিচিতি।',
  introduction: 'প্রথম অনুচ্ছেদ।\n\n<script>চালানো যাবে না।</script>',
  sections: [
    { heading: 'প্রথম অধ্যায়', body: 'সাধারণ লেখা।\n\n- প্রথম পয়েন্ট\n- দ্বিতীয় পয়েন্ট' },
    { heading: 'দ্বিতীয় অধ্যায়', body: 'আরও লেখা।\n\nএকটি দ্বিতীয় অনুচ্ছেদ।' },
  ],
  conclusion: 'প্রমাণের সীমা স্পষ্ট রাখুন।',
  references: [{ title: 'নির্ভরযোগ্য উৎস', url: 'https://example.org/research' }],
};

let checks = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  checks++;
}
function rejects(fn, pattern, message) {
  assert.throws(fn, pattern, message);
  checks++;
}

const article = validateArticle(fixture);
ok(article.slug === fixture.slug, 'Valid slug is normalized and preserved');
ok(article.sections.length === 2, 'Sections are preserved');
const changes = buildSiteChanges(source, article);
ok(Object.keys(changes).length === 6, 'One submission updates exactly six scoped files');
ok(changes['admin-test-article.html'].includes('<title>নতুন প্রবন্ধ &lt;script&gt;alert(1)&lt;/script&gt; — Ebrahim Ead</title>'), 'Title is escaped in HTML');
ok(changes['admin-test-article.html'].includes('&lt;script&gt;চালানো যাবে না।&lt;/script&gt;'), 'Body markup is emitted as inert text');
ok(!changes['admin-test-article.html'].includes('<script>alert(1)</script>'), 'User input cannot inject executable HTML');
ok(changes['admin-test-article.html'].includes('<ul>\n  <li>প্রথম পয়েন্ট</li>'), 'Plain-text bullet lists render as semantic lists');
ok(changes['admin-test-article.html'].includes('target="_blank" rel="noopener noreferrer nofollow"'), 'References use safe external-link attributes');
ok(changes['admin-test-article.html'].includes('https://ebrahim-ead.github.io/ead/admin-test-article.html'), 'Canonical and structured data point at the new page');
const jsonLdOpen = '<script type="application/ld+json" id="ead-schema">';
const jsonLdStart = changes['admin-test-article.html'].indexOf(jsonLdOpen);
const jsonLdEnd = changes['admin-test-article.html'].indexOf('</script>', jsonLdStart);
const jsonLdText = jsonLdStart >= 0 && jsonLdEnd > jsonLdStart
  ? changes['admin-test-article.html'].slice(jsonLdStart + jsonLdOpen.length, jsonLdEnd)
  : '';
ok(Boolean(jsonLdText), 'Generated JSON-LD script is present');
ok(JSON.parse(jsonLdText)['@graph']?.[0]?.headline === fixture.title, 'JSON-LD is valid and decodes escaped hostile text');
ok(changes['atheism.html'].includes('href="admin-test-article.html"'), 'Article card is added to the article listing');
ok(changes['atheism.html'].includes('নিজস্ব প্রবন্ধ · দর্শন'), 'Article card includes its category');
ok(changes['assets/search-index.js'].includes('admin-test-article.html'), 'New page appears in the search index');
ok(changes['assets/search-index.js'].includes('নতুন প্রবন্ধ'), 'Search title is retained');
ok(changes['sitemap.xml'].includes('<loc>https://ebrahim-ead.github.io/ead/admin-test-article.html</loc>'), 'New page is included in the sitemap');
const beforeShellVersion = Number(source.sw.match(/var SHELL_VERSION = 'v(\d+)'/)?.[1]);
const beforeDataVersion = source.sw.match(/var DATA_VERSION = 'v(\d+)'/)?.[1];
ok(changes['sw.js'].includes(`var SHELL_VERSION = 'v${beforeShellVersion + 1}'`), 'Shell cache version increments');
ok(changes['sw.js'].includes(`var DATA_VERSION = 'v${beforeDataVersion}'`), 'Data cache version remains unchanged');
ok(JSON.parse(changes[`content/admin-articles/${article.slug}.json`]).slug === article.slug, 'Editable source record is valid JSON');

const updatedListing = updateArticleListing(changes['atheism.html'], article);
ok((updatedListing.match(/href="admin-test-article\.html"/g) || []).length === 1, 'Updating a listing entry does not create a duplicate card');
const updatedSearch = updateSearchIndex(changes['assets/search-index.js'], { ...article, title: 'পরিমার্জিত শিরোনাম' });
ok((updatedSearch.match(/"u":"admin-test-article\.html"/g) || []).length === 1, 'Updating a search entry does not create a duplicate');
ok(updatedSearch.includes('পরিমার্জিত শিরোনাম'), 'Search entry reflects edits');
const updatedSitemap = updateSitemap(changes['sitemap.xml'], article);
ok((updatedSitemap.match(/admin-test-article\.html/g) || []).length === 1, 'Updating sitemap entry does not create a duplicate');

const page = validateArticle({ ...fixture, kind: 'page', slug: 'admin-test-page' });
const pageHtml = renderArticleHtml(source.template, page);
ok(pageHtml.includes('তথ্যপাতা'), 'General page is marked as a standalone information page');
ok(pageHtml.includes('href="index.html"'), 'General page points back to the site home');
ok(!updateArticleListing(source.atheism, page).includes('admin-test-page.html'), 'General page is not inserted into the article list');

rejects(() => validateArticle({ ...fixture, slug: '../index' }), /Slug/, 'Path traversal/invalid slugs are rejected');
rejects(() => validateArticle({ ...fixture, references: [{ title: 'unsafe', url: 'javascript:alert(1)' }] }), /HTTPS/, 'Non-HTTPS references are rejected');
rejects(() => validateArticle({ ...fixture, sections: [] }), /অধ্যায়/, 'An empty section list is rejected');
rejects(() => validateArticle({ ...fixture, category: 'অজানা বিভাগ' }), /বিভাগের তালিকা/, 'Unknown categories are rejected');

console.log(`Admin builder: ${checks} checks passed.`);
