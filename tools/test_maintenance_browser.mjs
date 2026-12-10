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
const server = createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  const name = path.resolve(root, `.${pathname}`);
  if (!name.startsWith(root + path.sep) || !existsSync(name) || !statSync(name).isFile()) return response.writeHead(404).end();
  const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
  response.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'application/octet-stream' });
  createReadStream(name).pipe(response);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await playwright.launch({ executablePath: await chromium.executablePath(), headless: true, args: chromium.args.filter(arg => arg !== '--disable-web-security') });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // Treat the two pages as simultaneously visible browser windows.
  await context.addInitScript(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }));
  let state = { active: false, scheduled: false, startAt: null, until: null, reason: '', scheduleAvailable: true, reasonAvailable: true, historyAvailable: true };
  await context.route('**/api/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    let body = {};
    if (pathname === '/api/auth') body = { email: 'অ্যাডমিন' };
    else if (pathname === '/api/content/records') body = { records: [] };
    else if (pathname === '/api/content/health') body = { status: 'ready' };
    else if (pathname === '/api/content/maintenance-history') body = { events: [] };
    else if (pathname === '/api/content/maintenance') {
      if (route.request().method() === 'POST') {
        const data = route.request().postDataJSON();
        state = { ...state, active: Boolean(data.until && !data.startAt), scheduled: Boolean(data.startAt), startAt: data.startAt, until: data.until, reason: data.reason || '' };
      }
      body = state;
    } else if (pathname === '/api/public/maintenance') body = { ...state, reason: state.active ? state.reason : '' };
    else if (pathname.includes('comments')) body = { comments: [] };
    else if (pathname.includes('questions')) body = { questions: [] };
    else if (pathname.includes('submissions')) body = { submissions: [] };
    else if (pathname.includes('suggestions')) body = { suggestions: [] };
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
  });
  const visitor = await context.newPage();
  // Disable only the maintenance polling timer in this visitor. Updates below
  // must therefore arrive through the notification channel, even on a busy CI
  // runner where wall-clock scheduling cannot meet a hard sub-2-second deadline.
  await visitor.addInitScript(() => {
    const original = window.setTimeout;
    window.__maintenancePollsSuppressed = 0;
    window.setTimeout = function (callback, delay, ...args) {
      if (typeof callback === 'function' && callback.name === 'check' && delay === 2000) {
        window.__maintenancePollsSuppressed++;
        return original.call(this, callback, 60000, ...args);
      }
      return original.call(this, callback, delay, ...args);
    };
  });
  await visitor.goto(`${origin}/index.html`, { waitUntil: 'domcontentloaded' });
  await visitor.waitForFunction(() => !document.documentElement.classList.contains('ead-maintenance-pending'));
  await visitor.waitForFunction(() => window.__maintenancePollsSuppressed > 0);
  const admin = await context.newPage();
  await admin.goto(`${origin}/admin.html`, { waitUntil: 'domcontentloaded' });
  await admin.fill('#login-password', '123456789012');
  await admin.click('#login-submit');
  await admin.waitForSelector('#admin-app:not([hidden])');
  await admin.click('#nav-toggle');
  await admin.click('[data-view="maintenance"]');
  await admin.waitForFunction(() => document.querySelector('#maintenance-badge').textContent.includes('চালু'));
  const dimensions = await admin.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  assert.ok(dimensions.document <= dimensions.viewport, 'Maintenance admin must not overflow horizontally on mobile');
  await admin.fill('#maintenance-reason', 'রক্ষণাবেক্ষণ');
  await admin.click('#maintenance-enable');
  await visitor.waitForSelector('#ead-maintenance-screen', { timeout: 8000 });
  assert.match(await visitor.locator('#ead-maintenance-reason').textContent(), /রক্ষণাবেক্ষণ/);
  await admin.click('#maintenance-disable');
  await visitor.waitForSelector('#ead-maintenance-screen', { state: 'detached', timeout: 8000 });
  await context.close();
  console.log('Maintenance real-browser mobile layout, close, reason, release and same-origin notification: OK');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
