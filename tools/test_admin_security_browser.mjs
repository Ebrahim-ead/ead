import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { chromium as playwright } from 'playwright-core';

process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs22.x';
const { default: chromium } = await import('@sparticuz/chromium');
const root = process.cwd();
const server = createServer((req, res) => {
  const name = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!name.startsWith(root + path.sep) || !existsSync(name) || !statSync(name).isFile()) return res.writeHead(404).end();
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
  res.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'application/octet-stream' }); createReadStream(name).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await playwright.launch({ executablePath: await chromium.executablePath(), headless: true, args: chromium.args.filter(arg => arg !== '--disable-web-security') });
  for (const width of [320, 390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    await context.route('**/api/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      let body = {};
      if (pathname === '/api/auth') body = { email: 'অ্যাডমিন' };
      else if (pathname === '/api/content/records') body = { records: [] };
      else if (pathname === '/api/content/health') body = { status: 'ready' };
      else if (pathname === '/api/content/security-log') body = { events: [{ type:'invalid_password', ip:'203.0.113.8', country:'BD', region:'Dhaka', asn:64500, browser:'Chrome', os:'Android', firstSeen:'2026-12-01T00:00:00.000Z', lastSeen:'2026-12-01T00:05:00.000Z', attempts:2 }] };
      else if (pathname === '/api/content/maintenance') body = { active:false, scheduled:false, until:null };
      else if (pathname === '/api/content/maintenance-history') body = { events:[] };
      else if (pathname.includes('comments')) body = { comments:[] };
      else if (pathname.includes('questions')) body = { questions:[] };
      else if (pathname.includes('submissions')) body = { submissions:[] };
      else if (pathname.includes('suggestions')) body = { suggestions:[] };
      await route.fulfill({ status:200, contentType:'application/json', headers:{'Access-Control-Allow-Origin':'*'}, body:JSON.stringify(body) });
    });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/admin.html`, { waitUntil:'domcontentloaded' });
    await page.fill('#login-password', '123456789012'); await page.click('#login-submit');
    await page.waitForSelector('#admin-app:not([hidden])');
    if (width <= 900) await page.click('#nav-toggle');
    await page.click('[data-view="security"]');
    await page.waitForSelector('#security-list .activity-item');
    assert.match(await page.locator('#security-list').innerText(), /203\.0\.113\.8/);
    assert.match(await page.locator('#security-list').innerText(), /ভুল পাসওয়ার্ড/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px viewport must not overflow`);
    await context.close();
  }
  console.log('Admin security mobile/desktop browser panel passed.');
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
