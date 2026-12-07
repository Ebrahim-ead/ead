#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium as playwright } from 'playwright-core';
process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs22.x';
const { default: chromium } = await import('@sparticuz/chromium');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.webp': 'image/webp', '.json': 'application/json' };
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
let browser;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  browser = await playwright.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
    await page.route('https://ead-content-admin.www-mdrazu55555.workers.dev/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ articles: [], submissions: [] }) }));
    await page.goto(`${base}/index.html`, { waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('.home-discover-card').count(), 3);
    assert.equal(await page.locator('.hero .btns a').count(), 2);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `homepage overflow at ${width}px`);
    if (width <= 768) {
      const burger = page.locator('.burger');
      assert.ok((await burger.boundingBox()).x + (await burger.boundingBox()).width <= width, 'menu control fits on screen');
      await burger.click();
      assert.equal(await burger.getAttribute('aria-expanded'), 'true');
      await page.locator('.nav-sub-toggle').click();
      assert.equal(await page.locator('.nav-sub-toggle').getAttribute('aria-expanded'), 'true');
      await page.keyboard.press('Escape');
      if (await burger.getAttribute('aria-expanded') === 'true') await burger.click();
    }
    await page.locator('[data-theme-toggle]').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `light theme overflow at ${width}px`);
    await page.goto(`${base}/logic.html`, { waitUntil: 'domcontentloaded' });
    const toc = page.locator('.rd-inline-toc');
    if (width < 1400) {
      assert.ok(await toc.isVisible());
      await toc.locator('summary').click();
      const first = toc.locator('a').first();
      const href = await first.getAttribute('href');
      await first.click();
      assert.equal(decodeURIComponent(new URL(page.url()).hash), href);
      assert.ok(await page.evaluate(id => Boolean(document.getElementById(id.slice(1))), href));
    } else assert.equal(await toc.isVisible(), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `article overflow at ${width}px`);
    await page.goto(`${base}/atheism.html`, { waitUntil: 'domcontentloaded' });
    assert.ok(await page.locator('.article-card-meta').count() >= 10, 'static cards retain individual author metadata');
    await page.close();
  }
  const dynamic = await browser.newPage({ viewport: { width: 390, height: 850 }, reducedMotion: 'reduce' });
  const article = { slug: 'design-test', kind: 'article', title: 'পরীক্ষার প্রবন্ধ', category: 'দর্শন', excerpt: 'সংক্ষিপ্ত পরিচিতি', introduction: 'ভূমিকা', sections: [{ heading: 'প্রথম অংশ', body: 'পাঠ' }, { heading: 'দ্বিতীয় অংশ', body: 'পাঠ' }, { heading: 'তৃতীয় অংশ', body: 'পাঠ' }], references: [] };
  const record = { ...article, article, status: 'published', publishedAt: '2026-10-30T00:00:00Z' };
  await dynamic.route('https://ead-content-admin.www-mdrazu55555.workers.dev/**', route => {
    const url = new URL(route.request().url());
    const payload = url.searchParams.has('slug') ? { record } : { records: [record], submissions: [] };
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(payload) });
  });
  await dynamic.goto(`${base}/atheism.html`, { waitUntil: 'domcontentloaded' });
  const dynamicCard = dynamic.locator('[data-direct-admin-article]');
  await dynamicCard.waitFor();
  assert.match(await dynamicCard.locator('.article-card-meta').innerText(), /Ebrahim Ead/);
  assert.ok(await dynamicCard.locator('time').count());
  await dynamic.goto(`${base}/own-writing.html?slug=design-test`, { waitUntil: 'domcontentloaded' });
  const dynamicToc = dynamic.locator('.rd-inline-toc-dynamic');
  await dynamicToc.waitFor();
  await dynamicToc.locator('summary').click();
  await dynamicToc.locator('a').nth(1).click();
  assert.equal(new URL(dynamic.url()).hash, '#reading-section-2');
  await dynamic.close();
  console.log('Design browser regression passed at 320, 390, 768 and 1440px, including dynamic articles.');
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
