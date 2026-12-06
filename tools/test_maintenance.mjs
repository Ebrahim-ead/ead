import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import worker from '../cloudflare-admin/worker.mjs';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('cloudflare-admin/migrations/0007_site_maintenance.sql', 'utf8'));
const db = { prepare(sql) { let values = []; return { bind(...args) { values = args; return this; }, async first() { return sqlite.prepare(sql).get(...values) || null; }, async run() { return sqlite.prepare(sql).run(...values); } }; } };
const origin = 'https://ebrahim-ead.github.io';
const env = { CONTENT_DB: db, ADMIN_PASSWORD: 'R8!xq-4Vn2', ADMIN_ALLOWED_ORIGINS: origin };
async function call(path, { token, method = 'GET', body, requestOrigin = origin } = {}) {
  const headers = { Origin: requestOrigin };
  if (token) headers['X-Ead-Admin-Token'] = token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return worker.fetch(new Request('https://example.workers.dev' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
}
const admin = '/api/content/maintenance', pub = '/api/public/maintenance', token = env.ADMIN_PASSWORD;
assert.equal((await call(admin)).status, 401);
assert.equal((await call(admin, { method: 'POST', body: { until: null } })).status, 401);
assert.equal((await call(admin, { token, requestOrigin: 'https://evil.example' })).status, 403);
assert.equal((await (await call(pub)).json()).active, false);
for (const until of ['not-a-date', '2000-01-01T00:00:00.000Z', 123, '2026-02-30T00:00:00.000Z']) {
  assert.equal((await call(admin, { token, method: 'POST', body: { until } })).status, 400);
}
let until = new Date(Date.now() + 3600000).toISOString();
let response = await call(admin, { token, method: 'POST', body: { until } });
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { active: true, until });
response = await call(pub);
assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
assert.match(response.headers.get('Cache-Control'), /no-store/);
assert.deepEqual(await response.json(), { active: true, until });
assert.equal((await call(pub, { method: 'POST', body: { until: null } })).status, 405);
await call(admin, { token, method: 'POST', body: { until: null } });
assert.equal((await (await call(pub)).json()).active, false);
sqlite.prepare('UPDATE site_maintenance SET until_at = ? WHERE id = 1').run('2000-01-01T00:00:00.000Z');
assert.equal((await (await call(pub)).json()).active, false, 'expiry requires no scheduled job');
assert.equal((await worker.fetch(new Request('https://example.workers.dev' + pub), {})).status, 503);

const script = readFileSync('assets/maintenance.js', 'utf8');
async function browser(statuses) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><p id="content">site</p></body></html>', { runScripts: 'outside-only', url: origin + '/ead/' });
  const timers = [];
  dom.window.setTimeout = (fn, ms) => { if (ms === 30000) timers.push(fn); return 1; };
  dom.window.clearTimeout = () => {};
  dom.window.fetch = async () => { const next = statuses.shift(); if (next instanceof Error) throw next; return { ok: true, async json() { return next; } }; };
  dom.window.eval(script);
  await new Promise(resolve => setImmediate(resolve));
  return { dom, timers };
}
let b = await browser([{ active: true, until }, { active: false, until: null }]);
assert.ok(b.dom.window.document.documentElement.classList.contains('ead-maintenance-active'));
assert.match(b.dom.window.document.querySelector('#ead-maintenance-screen').textContent, /সাময়িকভাবে বন্ধ/);
assert.ok(!b.dom.window.document.documentElement.classList.contains('ead-maintenance-pending'));
await b.timers.shift()();
assert.equal(b.dom.window.document.querySelector('#ead-maintenance-screen'), null);
assert.ok(!b.dom.window.document.documentElement.classList.contains('ead-maintenance-active'));
b.dom.window.close();
b = await browser([new Error('offline')]);
assert.ok(!b.dom.window.document.documentElement.classList.contains('ead-maintenance-pending'));
assert.ok(!b.dom.window.document.documentElement.classList.contains('ead-maintenance-active'));
b.dom.window.close();
function walk(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(x => x.isDirectory() ? walk(dir + '/' + x.name) : [dir + '/' + x.name]); }
for (const path of [...walk('grantho'), ...readdirSync('.').filter(x => x.endsWith('.html'))].filter(x => x.endsWith('.html') && !['admin.html','googleb9626bdb2e3f9082.html'].includes(x))) {
  assert.match(readFileSync(path, 'utf8'), /<script src="[^"\n]*assets\/maintenance\.js\?v=1"><\/script>/, path);
}
console.log('Maintenance API, expiry, visitor notice and coverage: OK');
