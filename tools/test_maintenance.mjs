import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import worker from '../cloudflare-admin/worker.mjs';

function d1(sqlite) {
  return { prepare(sql) { let values = []; return { bind(...args) { values = args; return this; }, async first() { return sqlite.prepare(sql).get(...values) || null; }, async run() { return sqlite.prepare(sql).run(...values); } }; } };
}
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('cloudflare-admin/migrations/0007_site_maintenance.sql', 'utf8'));
const origin = 'https://ebrahim-ead.github.io';
const env = { CONTENT_DB: d1(sqlite), ADMIN_PASSWORD: 'R8!xq-4Vn2', ADMIN_ALLOWED_ORIGINS: origin };
async function call(path, { token, method = 'GET', body, requestOrigin = origin } = {}) {
  const headers = { Origin: requestOrigin };
  if (token) headers['X-Ead-Admin-Token'] = token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return worker.fetch(new Request('https://example.workers.dev' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
}
const admin = '/api/content/maintenance', pub = '/api/public/maintenance', token = env.ADMIN_PASSWORD;
const post = body => call(admin, { token, method: 'POST', body });
assert.equal((await call(admin)).status, 401);
assert.equal((await call(admin, { method: 'POST', body: { until: null } })).status, 401);
assert.equal((await call(admin, { token, requestOrigin: 'https://evil.example' })).status, 403);
assert.equal((await (await call(pub)).json()).active, false);
for (const until of ['not-a-date', '2000-01-01T00:00:00.000Z', 123, '2026-02-30T00:00:00.000Z']) assert.equal((await post({ until })).status, 400);
const future = ms => new Date(Date.now() + ms).toISOString();
let until = future(7200000), startAt = future(3600000);
let response = await post({ until });
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { active: true, scheduled: false, startAt: null, until, scheduleAvailable: false });
assert.equal((await post({ until, startAt })).status, 503, 'Scheduling is rejected safely until migration exists');
assert.equal((await (await call(pub)).json()).active, true, 'Rejected schedule preserves the existing active notice');
sqlite.exec(readFileSync('cloudflare-admin/migrations/0008_maintenance_start.sql', 'utf8'));
assert.deepEqual(await (await call(pub)).json(), { active: true, scheduled: false, startAt: null, until, scheduleAvailable: true }, 'Migration preserves the active legacy period');
for (const value of ['invalid', future(-3600000), until, future(10800000)]) assert.equal((await post({ until, startAt: value })).status, 400);
assert.equal((await post({ until: null, startAt })).status, 400);
response = await post({ until, startAt });
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { active: false, scheduled: true, startAt, until, scheduleAvailable: true });
response = await call(pub);
assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
assert.match(response.headers.get('Cache-Control'), /no-store/);
assert.equal((await response.json()).scheduled, true);
assert.equal((await call(pub, { method: 'POST', body: { until: null } })).status, 405);
sqlite.prepare('UPDATE site_maintenance SET start_at = ? WHERE id = 1').run(future(-60000));
assert.equal((await (await call(pub)).json()).active, true, 'A scheduled start becomes active without a background job');
sqlite.prepare('UPDATE site_maintenance SET until_at = ? WHERE id = 1').run(future(-1000));
assert.equal((await (await call(pub)).json()).active, false, 'Expiry requires no scheduled job');
await post({ until, startAt });
await post({ until: null });
assert.deepEqual(await (await call(pub)).json(), { active: false, scheduled: false, startAt: null, until: null, scheduleAvailable: true }, 'Manual release clears the schedule');
assert.equal((await worker.fetch(new Request('https://example.workers.dev' + pub), {})).status, 503);

const script = readFileSync('assets/maintenance.js', 'utf8');
async function browser(statuses) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><p id="content">site</p></body></html>', { runScripts: 'outside-only', url: origin + '/ead/' });
  const timers = [];
  dom.window.setTimeout = (fn, ms) => { if (ms === 5000) timers.push(fn); return 1; };
  dom.window.clearTimeout = () => {};
  dom.window.fetch = async () => { const next = statuses.shift(); if (next instanceof Error) throw next; return { ok: true, async json() { return next; } }; };
  dom.window.eval(script);
  await new Promise(resolve => setImmediate(resolve));
  return { dom, timers };
}
let b = await browser([{ active: false, scheduled: true, startAt, until }, { active: true, until }, { active: false, until: null }]);
assert.ok(!b.dom.window.document.documentElement.classList.contains('ead-maintenance-active'));
await b.timers.shift()();
assert.ok(b.dom.window.document.documentElement.classList.contains('ead-maintenance-active'));
assert.match(b.dom.window.document.querySelector('#ead-maintenance-screen').textContent, /সাময়িকভাবে বন্ধ/);
assert.match(b.dom.window.document.querySelector('#ead-maintenance-screen').textContent, /বাংলাদেশ সময়/);
assert.ok(!b.dom.window.document.documentElement.classList.contains('ead-maintenance-pending'));
await b.timers.shift()();
assert.equal(b.dom.window.document.querySelector('#ead-maintenance-screen'), null);
assert.ok(!b.dom.window.document.documentElement.classList.contains('ead-maintenance-active'));
b.dom.window.close();
b = await browser([new Error('offline')]);
assert.ok(!b.dom.window.document.documentElement.classList.contains('ead-maintenance-pending'));
assert.ok(!b.dom.window.document.documentElement.classList.contains('ead-maintenance-active'));
b.dom.window.close();
b = await browser([{ active: true, until }, new Error('offline')]);
await b.timers.shift()();
assert.ok(b.dom.window.document.documentElement.classList.contains('ead-maintenance-active'), 'Known active notice remains on network failure');
b.dom.window.close();
function walk(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(x => x.isDirectory() ? walk(dir + '/' + x.name) : [dir + '/' + x.name]); }
for (const path of [...walk('grantho'), ...readdirSync('.').filter(x => x.endsWith('.html'))].filter(x => x.endsWith('.html') && !['admin.html','googleb9626bdb2e3f9082.html'].includes(x))) {
  assert.match(readFileSync(path, 'utf8'), /<script src="[^"\n]*assets\/maintenance\.js\?v=2"><\/script>/, path);
}
console.log('Maintenance schedule, migration compatibility, expiry, visitor notice and coverage: OK');
