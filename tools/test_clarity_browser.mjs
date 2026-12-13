import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { chromium as playwright } from 'playwright-core';
process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs22.x';
const { default: chromium } = await import('@sparticuz/chromium');
const root = process.cwd();
const server = createServer((req,res) => {
  let pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname).replace(/^\/ead\//, '/');
  if (pathname === '/') pathname = '/index.html';
  const name = path.resolve(root, '.' + pathname);
  if (!name.startsWith(root + path.sep) || !existsSync(name) || !statSync(name).isFile()) return res.writeHead(404).end();
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
  res.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'application/octet-stream' }); createReadStream(name).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await playwright.launch({ executablePath: await chromium.executablePath(), headless: true, args: chromium.args.filter(arg => arg !== '--disable-web-security') });
  for (const width of [320, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block' });
    let tags = 0;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'www.clarity.ms') { tags++; return route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* mocked provider */' }); }
      if (url.origin === origin) return route.continue();
      if (url.pathname.includes('/api/public/maintenance')) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"active":false}' });
      if (url.hostname.includes('tawk.to')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* mock tawk */' });
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(origin + '/ead/index.html', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.ead-analytics');
    assert.equal(tags, 0, 'No tracking request before opt-in');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Consent banner fits viewport');
    await page.click('[data-choice="deny"]');
    assert.equal(tags, 0); assert.equal(await page.evaluate(() => localStorage.getItem('ead.clarity.consent.v1')), 'deny');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.ead-analytics-settings');
    assert.equal(tags, 0); assert.equal(await page.locator('.ead-analytics').count(), 0);
    await page.click('.ead-analytics-settings');
    await page.click('[data-choice="allow"]');
    await page.waitForFunction(() => document.querySelector('script[src="https://www.clarity.ms/tag/zsi0uqi5s6"]'));
    await page.waitForTimeout(150);
    assert.equal(tags, 1); assert.equal(await page.getAttribute('body', 'data-clarity-mask'), 'true');
    assert.equal(await page.evaluate(() => window.clarity.q[0][1].analytics_Storage), 'granted');
    assert.equal(await page.evaluate(() => window.clarity.q[0][1].ad_Storage), 'denied');
    await page.goto(origin + '/ead/ask.html', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.ead-analytics-settings'); await page.waitForTimeout(150);
    assert.equal(tags, 1, 'Private form must not load Clarity even after consent');
    await page.goto(origin + '/ead/index.html?q=personal', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.ead-analytics-settings'); await page.waitForTimeout(150);
    assert.equal(tags, 1, 'Query-bearing URLs must not load Clarity');
    await page.goto(origin + '/ead/index.html', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('script[src="https://www.clarity.ms/tag/zsi0uqi5s6"]', { state:'attached' });
    await page.waitForTimeout(100); assert.equal(tags, 2);
    await page.click('.ead-analytics-settings');
    await Promise.all([page.waitForLoadState('domcontentloaded'), page.click('[data-choice="deny"]')]);
    await page.waitForFunction(() => localStorage.getItem('ead.clarity.consent.v1') === 'deny');
    await page.waitForTimeout(150); assert.equal(tags, 2, 'Withdrawal should not restart the tag');
    await context.close();
  }
  console.log('Clarity consent browser: mobile/desktop opt-in, denial, protected pages and withdrawal OK.');
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
