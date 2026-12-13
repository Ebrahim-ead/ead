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
    let tags = 0, runtimes = 0, uploads = 0;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      // Model the actual two-stage Microsoft loader and upload path. A stub
      // that stops at the first tag cannot detect a CSP-blocked runtime.
      if (url.hostname === 'www.clarity.ms' && url.pathname.startsWith('/tag/')) {
        tags++;
        return route.fulfill({ status: 200, contentType: 'application/javascript', body: "const runtime=document.createElement('script');runtime.src='https://scripts.clarity.ms/test/clarity.js';document.head.appendChild(runtime);" });
      }
      if (url.hostname === 'scripts.clarity.ms') {
        runtimes++;
        return route.fulfill({ status: 200, contentType: 'application/javascript', body: "window.__clarityRuntimeLoaded=true;fetch('https://i.clarity.ms/collect',{method:'POST',body:'test'}).then(()=>window.__clarityUploadComplete=true);" });
      }
      if (url.hostname === 'i.clarity.ms' && url.pathname === '/collect') {
        uploads++;
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'ok' });
      }
      if (url.origin === origin) return route.continue();
      if (url.pathname.includes('/api/public/maintenance')) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"active":false}' });
      if (url.hostname.includes('tawk.to')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* mock tawk */' });
      return route.abort();
    });
    await context.addInitScript(() => localStorage.setItem('ead.clarity.consent.v1', 'deny'));
    const paths = ['/ead/index.html', '/ead/ask.html', '/ead/index.html?q=personal', '/ead/universe-infinite.html', '/ead/admin.html', '/admin/'];
    for (let i = 0; i < paths.length; i++) {
      const page = await context.newPage();
      await page.goto(origin + paths[i], { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('script[src="https://www.clarity.ms/tag/zsi0uqi5s6"]', { state: 'attached' });
      try {
        await page.waitForFunction(() => window.__clarityRuntimeLoaded && window.__clarityUploadComplete, null, { timeout: 10000 });
      } catch (error) {
        throw new Error(`${paths[i]} tag=${tags} runtime=${runtimes} upload=${uploads}: ${error}`);
      }
      assert.equal(tags, i + 1, `${paths[i]} requests the provider tag`);
      assert.equal(runtimes, i + 1, `${paths[i]} loads the provider runtime`);
      assert.equal(uploads, i + 1, `${paths[i]} sends an upload`);
      assert.equal(await page.locator('.ead-analytics, .ead-analytics-settings').count(), 0);
      assert.equal(await page.getAttribute('body', 'data-clarity-mask'), null);
      assert.equal(await page.evaluate(() => window.clarity.q), undefined);
      await page.close();
    }
    await context.close();
  }
  console.log('Clarity browser: mobile/desktop, public/private pages, prior refusal and admin CSP and two-stage upload OK (provider mocked).');
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
