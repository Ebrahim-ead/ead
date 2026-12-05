#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium as playwright } from 'playwright-core';

// @sparticuz/chromium bundles the browser and its Amazon Linux runtime libraries
// on npm, so this real-browser regression test needs no CDN/browser download.
process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs22.x';
const { default: chromium } = await import('@sparticuz/chromium');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API_HOST = 'https://ead-content-admin.www-mdrazu55555.workers.dev';
const OLD_SLUG = 'legacy-shared-article';
const NEW_SLUG = 'canonical-current-article';
const PUBLISHED_AT = '2026-10-30T00:00:00.000Z';
const UPDATED_AT = '2026-10-31T00:00:00.000Z';
const article = {
  kind: 'article',
  slug: NEW_SLUG,
  title: 'নতুন canonical প্রবন্ধ',
  category: 'দর্শন',
  subtitle: 'বাস্তব Chromium regression test',
  excerpt: 'পুরোনো ঠিকানা থেকে নতুন canonical লেখায় নিরাপদে পৌঁছায়।',
  introduction: 'এটি একটি browser-rendered test article।',
  sections: [{ heading: 'ঠিকানা', body: 'Query-based permalink অক্ষুণ্ণ থাকে।' }],
  conclusion: '',
  references: [],
};
const record = {
  slug: NEW_SLUG,
  kind: 'article',
  title: article.title,
  category: article.category,
  subtitle: article.subtitle,
  excerpt: article.excerpt,
  status: 'published',
  publishedAt: PUBLISHED_AT,
  updatedAt: UPDATED_AT,
  article,
};
const summary = {
  slug: NEW_SLUG,
  kind: 'article',
  title: article.title,
  category: article.category,
  subtitle: article.subtitle,
  excerpt: article.excerpt,
  searchText: [article.title, article.category, article.subtitle, article.excerpt].join(' '),
  status: 'published',
  publishedAt: PUBLISHED_AT,
  updatedAt: UPDATED_AT,
};
const pageSummary = {
  slug: 'browser-information-page',
  kind: 'page',
  title: 'বাস্তব ব্রাউজার তথ্যপাতা',
  category: article.category,
  subtitle: '',
  excerpt: 'তথ্যপাতার তালিকার browser regression test।',
  searchText: 'বাস্তব ব্রাউজার তথ্যপাতা',
  status: 'published',
  publishedAt: PUBLISHED_AT,
  updatedAt: UPDATED_AT,
};
const MIME = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml'],
  ['.woff2', 'font/woff2'],
  ['.ico', 'image/x-icon'],
]);
let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks++;
}
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}

const server = createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url || '/', 'http://127.0.0.1').pathname);
  const filePath = path.resolve(ROOT, `.${pathname}`);
  if (!filePath.startsWith(`${ROOT}${path.sep}`) && filePath !== path.join(ROOT, 'index.html')) {
    response.writeHead(403).end('Forbidden');
    return;
  }
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    response.writeHead(404).end('Not found');
    return;
  }
  response.writeHead(200, {
    'Content-Type': MIME.get(path.extname(filePath)) || 'application/octet-stream',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(filePath).pipe(response);
});

let browser;
let serverOrigin;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  serverOrigin = `http://127.0.0.1:${address.port}`;
  const executablePath = await chromium.executablePath();
  browser = await playwright.launch({
    executablePath,
    headless: true,
    args: chromium.args.filter((argument) => argument !== '--disable-web-security'),
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  const apiRequests = [];
  await context.route(`${API_HOST}/api/public/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    apiRequests.push(url.pathname + url.search);
    let payload;
    if (url.pathname === '/api/public/content') {
      payload = url.searchParams.has('slug') ? { record } : { records: [summary, pageSummary] };
    } else if (url.pathname === '/api/public/submissions') {
      payload = { submissions: [] };
    } else if (url.pathname === '/api/public/comments') {
      payload = { comments: [] };
    } else {
      await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not found' }) });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(payload),
    });
  });
  await context.route('https://**/*', async (route) => {
    if (route.request().url().startsWith(API_HOST)) return route.fallback();
    await route.abort('blockedbyclient');
  });

  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(`${serverOrigin}/own-writing.html?slug=${OLD_SLUG}`, { waitUntil: 'networkidle' });
  await page.locator('#own-writing-article h1').waitFor();
  await page.waitForFunction((slug) => new URL(location.href).searchParams.get('slug') === slug, NEW_SLUG);

  equal(new URL(page.url()).pathname, '/own-writing.html', 'Slug rename keeps the current own-writing.html route');
  equal(new URL(page.url()).searchParams.get('slug'), NEW_SLUG, 'A legacy shared URL is replaced with the current slug in Chromium');
  equal(await page.title(), `${article.title} — Ebrahim Ead`, 'The real browser updates the document title from D1 content');
  equal(await page.locator('link[rel="canonical"]').getAttribute('href'), `https://ebrahim-ead.github.io/ead/own-writing.html?slug=${NEW_SLUG}`, 'The canonical URL uses the current query-based GitHub Pages permalink');
  equal(await page.locator('meta[name="description"]').getAttribute('content'), article.excerpt, 'The real browser updates the page description');
  equal(await page.locator('meta[property="og:url"]').getAttribute('content'), `https://ebrahim-ead.github.io/ead/own-writing.html?slug=${NEW_SLUG}`, 'Open Graph URL follows the resolved canonical slug');
  equal(await page.locator('#own-writing-article h1').innerText(), article.title, 'The renamed article is rendered in the real browser');
  equal(await page.locator('#own-writing-article img').count(), 0, 'Article content does not inject arbitrary image markup');
  const schema = await page.locator('#ead-schema').evaluate((element) => JSON.parse(element.textContent));
  const schemaArticle = schema['@graph'].find((node) => node['@type'] === 'Article');
  equal(schemaArticle.headline, article.title, 'The real browser exposes current Article JSON-LD');
  equal(schemaArticle.datePublished, PUBLISHED_AT, 'JSON-LD carries the published timestamp');
  equal(schemaArticle.dateModified, UPDATED_AT, 'JSON-LD carries the modified timestamp');
  equal(schemaArticle.mainEntityOfPage['@id'], `https://ebrahim-ead.github.io/ead/own-writing.html?slug=${NEW_SLUG}`, 'JSON-LD links to the canonical reader route');
  check(apiRequests.includes(`/api/public/content?slug=${OLD_SLUG}`), 'The browser requests the legacy slug so the D1 alias can resolve it');
  check(pageErrors.length === 0, `The dynamic reader has no uncaught browser exceptions: ${pageErrors.join('; ')}`);

  const listingPage = await context.newPage();
  const listingErrors = [];
  listingPage.on('pageerror', (error) => listingErrors.push(error.message));
  await listingPage.goto(`${serverOrigin}/own-writing.html`, { waitUntil: 'networkidle' });
  await listingPage.locator('#own-writing-page a').first().waitFor();
  equal(await listingPage.locator('#own-writing-page a').first().getAttribute('href'), 'own-writing.html?slug=browser-information-page', 'A real-browser listing card keeps the public query-based URL format');
  equal(await listingPage.locator('#own-writing-page').isVisible(), true, 'The D1 listing becomes visible after the API response');
  check(listingErrors.length === 0, `The listing has no uncaught browser exceptions: ${listingErrors.join('; ')}`);
  const overflow = await listingPage.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const offenders = [...document.body.querySelectorAll('*')].map((element) => {
      const rect = element.getBoundingClientRect();
      return { tag: element.tagName, id: element.id, className: String(element.className || '').slice(0, 80), left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width) };
    }).filter((item) => item.right > viewport + 1 || item.left < -viewport)
      .sort((a, b) => b.right - a.right).slice(0, 8);
    return { viewport, document: document.documentElement.scrollWidth, offenders };
  });
  check(overflow.document <= overflow.viewport + 1, `The writing reader has no mobile horizontal overflow (${overflow.document}px / ${overflow.viewport}px); offenders=${JSON.stringify(overflow.offenders)}`);
  const burger = listingPage.locator('.burger');
  await burger.click();
  equal(await burger.getAttribute('aria-expanded'), 'true', 'The real mobile menu opens accessibly with reduced motion enabled');
  const menuBox = await listingPage.locator('#site-nav').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { left: Math.round(rect.left), right: Math.round(rect.right), viewport: document.documentElement.clientWidth };
  });
  check(menuBox.left >= 0 && menuBox.right <= menuBox.viewport, `The mobile menu remains centered and inside the viewport with reduced motion: ${JSON.stringify(menuBox)}`);
  await burger.click();
  equal(await burger.getAttribute('aria-expanded'), 'false', 'The real mobile menu closes accessibly');
  console.log(`Own-writing Chromium browser regression: ${checks} real-browser checks passed.`);
} catch (error) {
  console.error(error.stack || error.message || String(error));
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
}
