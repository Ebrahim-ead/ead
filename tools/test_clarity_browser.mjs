import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium as playwright } from 'playwright-core';
process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs22.x';
const { default: chromium } = await import('@sparticuz/chromium');
const root = process.cwd();
const csp = readFileSync('cloudflare-admin/public/_headers', 'utf8').match(/Content-Security-Policy: ([^\n]+)/)[1];
const server = createServer((req, res) => {
  let pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  const adminWorker = pathname.startsWith('/admin/');
  if (adminWorker) pathname = '/cloudflare-admin/public' + (pathname === '/admin/' ? '/admin/index.html' : pathname);
  else pathname = pathname.replace(/^\/ead\//, '/');
  if (pathname === '/') pathname = '/index.html';
  const name = path.resolve(root, '.' + pathname);
  if (!name.startsWith(root + path.sep) || !existsSync(name) || !statSync(name).isFile()) return res.writeHead(404).end();
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
  const headers = { 'Content-Type': types[path.extname(name)] || 'application/octet-stream' };
  if (adminWorker) headers['Content-Security-Policy'] = csp;
  res.writeHead(200, headers); createReadStream(name).pipe(res);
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
    await context.addInitScript(() => localStorage.setItem('ead.clarity.consent.v1', 'deny'));
    const page = await context.newPage();
    const paths = ['/ead/index.html', '/ead/ask.html', '/ead/index.html?q=personal', '/ead/universe-infinite.html', '/ead/admin.html', '/admin/'];
    for (let i = 0; i < paths.length; i++) {
      await page.goto(origin + paths[i], { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('script[src="https://www.clarity.ms/tag/zsi0uqi5s6"]', { state: 'attached' });
      await page.waitForTimeout(200);
      assert.equal(tags, i + 1, `${paths[i]} requests the provider (including admin CSP)`);
      assert.equal(await page.locator('.ead-analytics, .ead-analytics-settings').count(), 0);
      assert.equal(await page.getAttribute('body', 'data-clarity-mask'), null);
      assert.equal(await page.evaluate(() => window.clarity.q), undefined);
    }
    await context.close();
  }
  console.log('Clarity browser: mobile/desktop, public/private pages, prior refusal and admin CSP OK (provider mocked).');
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
