#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../own-writing.html', import.meta.url), 'utf8');
const readerScript = readFileSync(new URL('../assets/own-writing.js', import.meta.url), 'utf8');
const searchScript = readFileSync(new URL('../assets/site-search.js', import.meta.url), 'utf8');
const searchIndexScript = readFileSync(new URL('../assets/search-index.js', import.meta.url), 'utf8');
const api = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/content';

const article = {
  kind: 'article',
  slug: 'public-article',
  title: 'নিজস্ব লেখা zxq <img src=x onerror=alert(1)>',
  category: 'দর্শন',
  subtitle: 'নিরাপদ রিডার পরীক্ষা',
  excerpt: 'প্রকাশিত লেখার একটি নমুনা।',
  introduction: 'প্রথম অনুচ্ছেদ।',
  sections: [{ heading: 'অধ্যায় <script>alert(1)</script>', body: 'সাধারণ লেখা।\n\n- প্রথম দিক\n- দ্বিতীয় দিক' }],
  conclusion: 'শেষ কথা।',
  references: [{ title: 'নির্ভরযোগ্য উৎস', url: 'https://example.org/source' }],
};
const publishedRecord = {
  slug: article.slug,
  kind: article.kind,
  title: article.title,
  category: article.category,
  subtitle: article.subtitle,
  excerpt: article.excerpt,
  status: 'published',
  updatedAt: '2026-10-31T00:00:00.000Z',
  publishedAt: '2026-10-30T00:00:00.000Z',
  article,
};
const publishedSummary = {
  slug: article.slug,
  kind: article.kind,
  title: article.title,
  category: article.category,
  subtitle: article.subtitle,
  excerpt: article.excerpt,
  searchText: `${article.title} ${article.category} ${article.subtitle} ${article.excerpt}`,
  status: 'published',
  updatedAt: publishedRecord.updatedAt,
  publishedAt: publishedRecord.publishedAt,
};
const pageArticle = {
  ...article,
  kind: 'page',
  slug: 'public-information-page',
  title: 'প্রকাশিত তথ্যপাতা',
  sections: [{ heading: 'তথ্য', body: 'তথ্যপাতার লেখা।' }],
};
const pageSummary = {
  slug: pageArticle.slug,
  kind: 'page',
  title: pageArticle.title,
  category: pageArticle.category,
  subtitle: pageArticle.subtitle,
  excerpt: pageArticle.excerpt,
  searchText: `${pageArticle.title} ${pageArticle.category} ${pageArticle.subtitle} ${pageArticle.excerpt}`,
  status: 'published',
  updatedAt: publishedRecord.updatedAt,
  publishedAt: publishedRecord.publishedAt,
};
let checks = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  checks++;
}
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}
const shellDocument = new JSDOM(html).window.document;
ok(Boolean(shellDocument.querySelector('nav#site-nav a[href="answers.html"]')), 'The dynamic writing page links directly to the public answers archive');
ok(Boolean(shellDocument.querySelector('footer a[href="ask.html"]')) && Boolean(shellDocument.querySelector('footer a[href="answers.html"]')), 'The dynamic writing footer links to both question submission and answers');
function domFor(url) {
  return new JSDOM(html, { url, runScripts: 'outside-only' });
}
function jsonResponse(data, { ok: success = true, status = 200 } = {}) {
  return { ok: success, status, json: async () => data };
}

// Public listing: only the anonymous public endpoint is used, and both content kinds get reader links.
const listingDom = domFor('https://ebrahim-ead.github.io/ead/own-writing.html');
const listingWindow = listingDom.window;
const listingCalls = [];
listingWindow.fetch = async (url, options = {}) => {
  listingCalls.push({ url: String(url), options });
  return jsonResponse({ records: [publishedSummary, pageSummary] });
};
listingWindow.eval(readerScript);
await new Promise((resolve) => setTimeout(resolve, 0));
const listingDocument = listingWindow.document;
equal(listingCalls.length, 1, 'The public listing makes one request to the published-content endpoint');
equal(listingCalls[0].url, api, 'The public listing uses the shared Worker read endpoint');
equal(listingCalls[0].options.method, 'GET', 'The public listing is read-only');
equal(listingCalls[0].options.credentials, 'omit', 'The public listing sends no credentials');
equal(listingCalls[0].options.mode, 'cors', 'The GitHub Pages reader uses cross-origin CORS');
equal(Object.hasOwn(publishedSummary, 'article'), false, 'Public listing records omit full article bodies for a compact response');
equal(listingDocument.querySelectorAll('#own-writing-page > .article-card').length, 2, 'Published articles and pages appear in the public listing');
equal(listingDocument.querySelectorAll('#own-writing-page a.article-card-link').length, 2, 'Each published listing card is a reader link');
equal(listingDocument.querySelector('#own-writing-page a').getAttribute('href'), 'own-writing.html?slug=public-article', 'Article cards use the query-based public reader URL');
equal(listingDocument.querySelectorAll('#own-writing-page .article-card')[1].textContent.includes(pageArticle.title), true, 'The public listing includes published general pages');
equal(listingDocument.querySelector('#published-content-status').textContent, '', 'A nonempty listing clears its loading status');

// Public reader: text is created with text nodes, metadata follows the selected slug, and HTTPS references are safe.
const detailDom = domFor(`https://ebrahim-ead.github.io/ead/own-writing.html?slug=${article.slug}`);
const detailWindow = detailDom.window;
const detailCalls = [];
detailWindow.fetch = async (url, options = {}) => {
  detailCalls.push({ url: String(url), options });
  return jsonResponse({ record: publishedRecord });
};
detailWindow.eval(readerScript);
await new Promise((resolve) => setTimeout(resolve, 0));
const detailDocument = detailWindow.document;
equal(detailCalls.length, 1, 'A query-based reader requests one published record');
equal(detailCalls[0].url, `${api}?slug=${article.slug}`, 'The reader sends the requested slug to the public API');
equal(detailCalls[0].options.credentials, 'omit', 'The public detail request does not send cookies or a password');
equal(detailDocument.querySelector('#own-writing-listing').hidden, true, 'Detail view hides the listing shell');
equal(detailDocument.querySelector('#own-writing-article').hidden, false, 'A valid public record shows the reader');
equal(detailDocument.querySelector('#own-writing-article h1').textContent, article.title, 'The reader displays the article title as text');
equal(detailDocument.querySelector('#own-writing-article img'), null, 'Stored title text cannot inject markup into the reader');
equal(detailDocument.querySelector('#own-writing-article script'), null, 'Stored section text cannot inject an executable script');
ok(detailDocument.querySelector('.article-body').textContent.includes('সাধারণ লেখা।'), 'Article introduction and sections are rendered');
ok(detailDocument.querySelector('.article-body').textContent.includes('প্রথম দিক'), 'Plain text bullet lists remain readable');
const reference = detailDocument.querySelector('.article-refs-list a');
equal(reference.href, 'https://example.org/source', 'HTTPS references retain their intended destination');
equal(reference.target, '_blank', 'External references open in a separate tab');
ok(reference.rel.includes('noopener') && reference.rel.includes('nofollow'), 'External references use safe link relations');
equal(detailDocument.title, `${article.title} — Ebrahim Ead`, 'The reader updates the document title from published content');
equal(detailDocument.querySelector('meta[name="description"]').content, article.excerpt, 'The reader updates its description metadata');
equal(detailDocument.querySelector('link[rel="canonical"]').href, `https://ebrahim-ead.github.io/ead/own-writing.html?slug=${article.slug}`, 'The canonical URL reflects the requested reader route');

// Invalid and unavailable slugs do not reveal private content or trigger an API request.
const invalidDom = domFor('https://ebrahim-ead.github.io/ead/own-writing.html?slug=../private-draft');
const invalidWindow = invalidDom.window;
let invalidFetchCount = 0;
invalidWindow.fetch = async () => { invalidFetchCount++; throw new Error('Must not fetch invalid slug'); };
invalidWindow.eval(readerScript);
await new Promise((resolve) => setTimeout(resolve, 0));
equal(invalidFetchCount, 0, 'Invalid slug syntax is rejected before contacting the public API');
equal(invalidWindow.document.querySelector('#own-writing-article').hidden, false, 'Invalid slug feedback remains visible');
ok(invalidWindow.document.querySelector('#own-writing-article').textContent.includes('ঠিকানাটি সঠিক নয়'), 'Invalid slug feedback is clear');

const missingDom = domFor('https://ebrahim-ead.github.io/ead/own-writing.html?slug=private-draft');
const missingWindow = missingDom.window;
missingWindow.fetch = async () => jsonResponse({ error: 'প্রকাশিত কনটেন্ট পাওয়া যায়নি।' }, { ok: false, status: 404 });
missingWindow.eval(readerScript);
await new Promise((resolve) => setTimeout(resolve, 0));
equal(missingWindow.document.querySelector('#own-writing-article').hidden, false, 'A 404 has a visible reader error state');
ok(missingWindow.document.querySelector('#own-writing-article').textContent.includes('প্রকাশিত কনটেন্ট পাওয়া যায়নি'), 'Unpublished or unknown slugs do not appear as article content');

const offlineDom = domFor('https://ebrahim-ead.github.io/ead/own-writing.html');
const offlineWindow = offlineDom.window;
offlineWindow.fetch = async () => { throw new Error('offline'); };
offlineWindow.eval(readerScript);
await new Promise((resolve) => setTimeout(resolve, 0));
ok(offlineWindow.document.querySelector('#published-content-status').textContent.length > 0, 'Network errors are communicated instead of silently hiding the listing');

// The site-search runtime folds D1-backed published content into normal page results.
const searchDom = new JSDOM('<!doctype html><html><head></head><body><button type="button" data-search-open>Search</button></body></html>', {
  url: 'https://ebrahim-ead.github.io/ead/index.html',
  runScripts: 'outside-only',
});
const searchWindow = searchDom.window;
const searchDocument = searchWindow.document;
searchWindow.__SEARCH_INDEX_PATH = '/ead/assets/search-index.js';
searchWindow.eval(searchIndexScript);
let searchFetchCount = 0;
searchWindow.fetch = async (url, options = {}) => {
  searchFetchCount++;
  equal(String(url), api, 'Site search fetches published content from the Worker API');
  equal(options.credentials, 'omit', 'Site search does not send admin credentials');
  return jsonResponse({ records: [publishedSummary, pageSummary] });
};
searchWindow.eval(searchScript);
searchDocument.querySelector('[data-search-open]').click();
const searchInput = searchDocument.querySelector('.ss-input');
searchInput.value = 'zx';
searchInput.dispatchEvent(new searchWindow.Event('input'));
await new Promise((resolve) => setTimeout(resolve, 150));
equal(searchFetchCount, 1, 'Typing into search loads the anonymous published-content feed once');
const dynamicResult = [...searchDocument.querySelectorAll('.ss-result')].find((item) => item.querySelector('.ss-name')?.textContent === article.title);
ok(Boolean(dynamicResult), 'Published D1 content appears in site-search results');
equal(dynamicResult.querySelector('a.ss-link').getAttribute('href'), '/ead/own-writing.html?slug=public-article', 'Search results point to the public query-based reader');

console.log(`Own-writing reader/search: ${checks} checks passed.`);
