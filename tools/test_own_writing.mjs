#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../own-writing.html', import.meta.url), 'utf8');
const readerScript = readFileSync(new URL('../assets/own-writing.js', import.meta.url), 'utf8');
const articlePagesScript = readFileSync(new URL('../assets/article-pages.js', import.meta.url), 'utf8');
const atheismHtml = readFileSync(new URL('../atheism.html', import.meta.url), 'utf8');
const searchScript = readFileSync(new URL('../assets/site-search.js', import.meta.url), 'utf8');
const searchIndexScript = readFileSync(new URL('../assets/search-index.js', import.meta.url), 'utf8');
const api = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/content';
const submissionsApi = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/submissions';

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
const readerSubmission = {
  slug: `reader-${'a'.repeat(32)}`,
  authorName: 'নতুন লেখক পরীক্ষা',
  title: 'পাঠকের নিজস্ব প্রবন্ধ',
  category: 'দর্শন',
  excerpt: 'পাঠকের লেখা নিয়ে একটি সংক্ষিপ্ত পরিচিতি।',
  publishedAt: '2026-10-31T00:00:00.000Z',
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
ok(Boolean(shellDocument.querySelector('nav#site-nav a[href="answers.html"]')), 'The writing page links directly to the public question-answer archive');
ok(!shellDocument.querySelector('nav#site-nav a[href="submit-writing.html"]'), 'The reader-submission link is not in the header');
ok(!shellDocument.querySelector('nav#site-nav a[href="topics.html"]'), 'The topics link is not in the header');
ok(Boolean(shellDocument.querySelector('footer a[href="submit-writing.html"]')), 'The writing footer links to reader submissions');
ok(Boolean(shellDocument.querySelector('footer a[href="topics.html"]')), 'The writing footer links to the topics page');
ok(Boolean(shellDocument.querySelector('footer a[href="ask.html"]')) && Boolean(shellDocument.querySelector('footer a[href="answers.html"]')), 'The writing footer links to question submission and question-answer archive');
function domFor(url) {
  return new JSDOM(html, { url, runScripts: 'outside-only' });
}
function jsonResponse(data, { ok: success = true, status = 200 } = {}) {
  return { ok: success, status, json: async () => data };
}

// Auxiliary listing: Admin articles live in the main article collection; this page is for info pages and reader writing.
const listingDom = domFor('https://ebrahim-ead.github.io/ead/own-writing.html');
const listingWindow = listingDom.window;
const listingCalls = [];
listingWindow.fetch = async (url, options = {}) => {
  listingCalls.push({ url: String(url), options });
  return String(url) === api
    ? jsonResponse({ records: [publishedSummary, pageSummary] })
    : jsonResponse({ submissions: [readerSubmission] });
};
listingWindow.eval(readerScript);
await new Promise((resolve) => setTimeout(resolve, 0));
const listingDocument = listingWindow.document;
equal(listingCalls.length, 2, 'The public listing reads both Admin-published content and approved reader submissions');
equal(listingCalls[0].url, api, 'The public listing uses the shared Worker content endpoint');
equal(listingCalls[1].url, submissionsApi, 'The public listing uses the public-only reader-submissions endpoint');
equal(listingCalls[0].options.method, 'GET', 'The public content listing is read-only');
equal(listingCalls[0].options.credentials, 'omit', 'The public listing sends no credentials');
equal(listingCalls[1].options.credentials, 'omit', 'Reader submissions are fetched without credentials');
equal(listingCalls[1].options.mode, 'cors', 'The GitHub Pages reader uses cross-origin CORS');
equal(Object.hasOwn(publishedSummary, 'article'), false, 'Public listing records omit full article bodies for a compact response');
equal(listingDocument.querySelectorAll('#own-writing-page > .article-card').length, 2, 'The auxiliary listing shows published pages and approved reader writing, not Admin articles');
equal(listingDocument.querySelectorAll('#own-writing-page a.article-card-link').length, 2, 'Each auxiliary listing card is a reader link');
equal(listingDocument.querySelector('#own-writing-page a').getAttribute('href'), 'own-writing.html?slug=public-information-page', 'General pages use the query-based reader URL');
ok(!listingDocument.querySelector('#own-writing-page').textContent.includes(article.title), 'Admin-published articles are not separated into the auxiliary listing');
equal(listingDocument.querySelectorAll('#own-writing-page .article-card')[0].textContent.includes(pageArticle.title), true, 'The auxiliary listing includes published general pages');
equal(listingDocument.querySelectorAll('#own-writing-page .article-card')[1].textContent.includes(readerSubmission.authorName), true, 'Reader cards visibly attribute the submitted author name');
equal(listingDocument.querySelectorAll('#own-writing-page .article-card')[1].querySelector('a').getAttribute('href'), `own-writing.html?slug=${readerSubmission.slug}`, 'Approved reader-writing cards link to their public detail view');
equal(listingDocument.querySelector('#published-content-status').textContent, '', 'A nonempty listing clears its loading status');

// Admin-written articles join the normal paginated article grid automatically.
const atheismDom = new JSDOM(atheismHtml, {
  url: 'https://ebrahim-ead.github.io/ead/atheism.html',
  runScripts: 'outside-only',
});
const atheismWindow = atheismDom.window;
const atheismGrid = atheismWindow.document.querySelector('#article-collection-list');
const staticArticleCount = atheismGrid.querySelectorAll(':scope > .article-card').length;
const adminArticleRecords = Array.from({ length: 10 }, (_, index) => ({
  ...publishedSummary,
  slug: `admin-panel-article-${index + 1}`,
  title: `Admin থেকে প্রকাশিত প্রবন্ধ ${index + 1}`,
  category: 'দর্শন',
  subtitle: 'স্বাভাবিক তালিকার কার্ড',
  excerpt: 'Admin-এ লেখা প্রকাশিত প্রবন্ধ।',
  publishedAt: `2026-10-${String(31 - index).padStart(2, '0')}T00:00:00.000Z`,
}));
const atheismCalls = [];
atheismWindow.__reveal = () => {};
atheismWindow.fetch = async (url, options = {}) => {
  atheismCalls.push({ url: String(url), options });
  equal(String(url), api, 'The article collection reads the public published-content endpoint');
  return jsonResponse({ records: [...adminArticleRecords, pageSummary, { ...readerSubmission, kind: 'article', readerSubmission: true }] });
};
atheismWindow.eval(articlePagesScript);
atheismWindow.eval(readerScript);
await new Promise((resolve) => setTimeout(resolve, 0));
equal(atheismCalls.length, 1, 'The main article collection loads D1 articles automatically');
equal(atheismWindow.document.querySelector('#published-content-section'), null, 'The separate Admin-published section is removed');
equal(atheismGrid.querySelectorAll(':scope > .article-card').length, staticArticleCount + adminArticleRecords.length, 'Admin articles join the normal published-article grid while information pages stay out');
const mergedCards = [...atheismGrid.querySelectorAll('[data-direct-admin-article]')];
equal(mergedCards.length, adminArticleRecords.length, 'Every published Admin article is inserted as a normal grid card');
equal(mergedCards[0].querySelector('h3').textContent, adminArticleRecords[0].title, 'Newest Admin articles keep the public API order');
equal(mergedCards[0].querySelector('.article-card-kicker').textContent, 'প্রবন্ধ · দর্শন', 'Admin article cards use the normal article label, not an ownership label');
equal(mergedCards[0].querySelector('a').getAttribute('href'), 'own-writing.html?slug=admin-panel-article-1', 'Admin article cards open their public reader detail');
const gridCards = [...atheismGrid.querySelectorAll(':scope > .article-card')];
const firstAdminIndex = gridCards.indexOf(mergedCards[0]);
const firstUnscheduledStaticIndex = gridCards.findIndex((card) => !card.hasAttribute('data-publish-at') && !card.hasAttribute('data-direct-admin-article'));
ok(firstAdminIndex >= 3 && firstAdminIndex < firstUnscheduledStaticIndex, 'Admin articles appear in the regular grid ahead of older static articles while scheduled cards retain priority');
ok(!atheismGrid.textContent.includes(pageArticle.title), 'Admin information pages are not mixed into the article collection');
ok(!atheismGrid.textContent.includes(readerSubmission.title), 'Reader submissions remain outside the regular Admin article collection');
equal(atheismWindow.document.querySelectorAll('.pager-num').length, Math.ceil((staticArticleCount + adminArticleRecords.length) / 8), 'Pagination refreshes to include newly loaded Admin articles');
equal(atheismWindow.document.querySelector('#article-collection-status').hidden, true, 'A successful D1 load leaves no extra Admin section or status message');
atheismWindow.close();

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
equal(detailDocument.querySelector('.article-back').getAttribute('href'), 'atheism.html', 'Admin article readers return to the normal article collection');
equal(detailDocument.querySelector('.article-kicker').textContent.includes('নিজস্ব প্রবন্ধ'), false, 'Admin article detail is not labeled as a separate own-writing category');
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
const articleSchema = JSON.parse(detailDocument.querySelector('#ead-schema').textContent);
const schemaArticle = articleSchema['@graph'].find((node) => node['@type'] === 'Article');
equal(schemaArticle.headline, article.title, 'The runtime Article structured data contains the published headline');
equal(schemaArticle.mainEntityOfPage['@id'], `https://ebrahim-ead.github.io/ead/own-writing.html?slug=${article.slug}`, 'Structured data points to the canonical GitHub Pages reader URL');
equal(schemaArticle.datePublished, publishedRecord.publishedAt, 'Article structured data includes its publication timestamp');
equal(schemaArticle.dateModified, publishedRecord.updatedAt, 'Article structured data includes its modification timestamp');

const aliasSlug = 'legacy-public-article';
const canonicalSlug = 'current-public-article';
const aliasArticle = { ...article, slug: canonicalSlug, title: 'Canonical article after rename' };
const aliasRecord = { ...publishedRecord, slug: canonicalSlug, title: aliasArticle.title, article: aliasArticle };
const aliasDom = domFor(`https://ebrahim-ead.github.io/ead/own-writing.html?slug=${aliasSlug}`);
const aliasWindow = aliasDom.window;
const aliasCalls = [];
aliasWindow.fetch = async (url) => {
  aliasCalls.push(String(url));
  return jsonResponse({ record: aliasRecord });
};
aliasWindow.eval(readerScript);
await new Promise((resolve) => setTimeout(resolve, 0));
equal(aliasCalls[0], `${api}?slug=${aliasSlug}`, 'Old shared URLs resolve through the public slug-alias API');
equal(aliasWindow.location.search, `?slug=${canonicalSlug}`, 'The reader replaces an old slug URL with the current canonical slug');
equal(aliasWindow.document.querySelector('link[rel="canonical"]').href, `https://ebrahim-ead.github.io/ead/own-writing.html?slug=${canonicalSlug}`, 'Canonical metadata uses the destination slug after alias resolution');
equal(aliasWindow.document.querySelector('#own-writing-article h1').textContent, aliasArticle.title, 'An old shared URL still displays the renamed article');

const readerDetailDom = domFor(`https://ebrahim-ead.github.io/ead/own-writing.html?slug=${readerSubmission.slug}`);
const readerDetailWindow = readerDetailDom.window;
const readerDetailCalls = [];
readerDetailWindow.fetch = async (url, options = {}) => {
  readerDetailCalls.push({ url: String(url), options });
  return jsonResponse({ submission: {
    ...readerSubmission,
    body: 'অনুমোদিত পাঠক-লেখার সম্পূর্ণ পাঠ।',
    sources: 'একটি বই, অধ্যায় ২।',
  } });
};
readerDetailWindow.eval(readerScript);
await new Promise((resolve) => setTimeout(resolve, 0));
const readerDetailDocument = readerDetailWindow.document;
equal(readerDetailCalls.length, 1, 'Reader-written detail uses one public submission request');
equal(readerDetailCalls[0].url, `${submissionsApi}?slug=${readerSubmission.slug}`, 'Reader-written detail uses its opaque public slug');
equal(readerDetailCalls[0].options.credentials, 'omit', 'Reader detail sends no private credentials');
equal(readerDetailDocument.querySelector('#own-writing-article h1').textContent, readerSubmission.title, 'Reader detail displays the submitted title');
equal(readerDetailDocument.querySelector('.article-back').getAttribute('href'), 'own-writing.html', 'Reader submissions return to their auxiliary listing');
equal(readerDetailDocument.querySelector('.article-meta span').textContent, `লেখক: ${readerSubmission.authorName}`, 'Reader detail attributes the work to its submitted author name');
ok(readerDetailDocument.querySelector('.article-body').textContent.includes('অনুমোদিত পাঠক-লেখার সম্পূর্ণ পাঠ।'), 'Approved reader body is rendered as plain text');
ok(readerDetailDocument.querySelector('.article-body').textContent.includes('একটি বই, অধ্যায় ২।'), 'Reader-provided sources are displayed in a separate source section');
equal(readerDetailDocument.querySelector('#own-writing-article script'), null, 'Reader-submitted text cannot inject a script into the public reader');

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
  equal(options.credentials, 'omit', 'Site search does not send admin credentials');
  if (String(url) === api) return jsonResponse({ records: [publishedSummary, pageSummary] });
  equal(String(url), submissionsApi, 'Site search separately reads the approved reader-writing feed');
  return jsonResponse({ submissions: [readerSubmission] });
};
searchWindow.eval(searchScript);
searchDocument.querySelector('[data-search-open]').click();
const searchInput = searchDocument.querySelector('.ss-input');
searchInput.value = 'zx';
searchInput.dispatchEvent(new searchWindow.Event('input'));
await new Promise((resolve) => setTimeout(resolve, 150));
equal(searchFetchCount, 2, 'Typing into search loads both anonymous publishing feeds once');
const dynamicResult = [...searchDocument.querySelectorAll('.ss-result')].find((item) => item.querySelector('.ss-name')?.textContent === article.title);
ok(Boolean(dynamicResult), 'Published D1 content appears in site-search results');
equal(dynamicResult.querySelector('a.ss-link').getAttribute('href'), '/ead/own-writing.html?slug=public-article', 'Search results point to the public query-based reader');
searchInput.value = 'নতুন লেখক পরীক্ষা';
searchInput.dispatchEvent(new searchWindow.Event('input'));
await new Promise((resolve) => setTimeout(resolve, 120));
const readerSearchResult = [...searchDocument.querySelectorAll('.ss-result')].find((item) => item.querySelector('.ss-name')?.textContent === readerSubmission.title);
ok(Boolean(readerSearchResult), 'Approved reader writing is searchable by its public author attribution');
equal(readerSearchResult.querySelector('.ss-tag').textContent, 'পাঠকের লেখা', 'Reader search results have a clear reader-writing label');
equal(readerSearchResult.querySelector('a.ss-link').getAttribute('href'), `/ead/own-writing.html?slug=${readerSubmission.slug}`, 'Reader search results route to their public article');

console.log(`Own-writing reader/search: ${checks} checks passed.`);
