import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
const code = readFileSync('assets/clarity-consent.js', 'utf8');
const key = 'ead.clarity.consent.v1';
const tag = 'https://www.clarity.ms/tag/zsi0uqi5s6';
function boot(url = 'https://ebrahim-ead.github.io/ead/index.html', choice = '', blocked = false) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><main>পাঠ</main><footer><div class="fgrid"><ul></ul></div></footer></body></html>', { url, runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  const w = dom.window;
  if (choice) w.localStorage.setItem(key, choice);
  if (blocked) Object.defineProperty(w, 'localStorage', { get() { throw new Error('blocked'); } });
  w.eval(code); w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  return dom;
}
function scripts(w) { return [...w.document.querySelectorAll('script[src]')].map(s => s.src); }
for (const choice of ['', 'allow']) {
  const dom = boot(undefined, choice), w = dom.window;
  assert.ok(scripts(w).includes(tag), 'Public page loads automatically');
  assert.equal(w.document.body.hasAttribute('data-clarity-mask'), false, 'Public content not explicitly masked');
  assert.equal(w.clarity.q, undefined, 'No fabricated consent signal');
  assert.equal(w.document.querySelector('.ead-analytics'), null, 'No consent banner');
  assert.ok(w.document.querySelector('.ead-analytics-settings'));
  w.eval(code); assert.equal(scripts(w).filter(s => s === tag).length, 1);
  w.document.cookie = '_clck=private; Path=/';
  w.document.querySelector('.ead-analytics-settings').click();
  assert.equal(w.localStorage.getItem(key), 'deny');
  assert.ok(!w.document.cookie.includes('_clck='));
  assert.equal(w.clarity.q.at(-1)[1].analytics_Storage, 'denied');
  dom.window.close();
}
for (const [choice, blocked] of [['deny', false], ['', true]]) {
  const dom = boot(undefined, choice, blocked), w = dom.window;
  assert.ok(!scripts(w).includes(tag), 'Existing refusal or inaccessible storage is respected');
  if (!blocked) {
    w.document.querySelector('.ead-analytics-settings').click();
    assert.equal(w.localStorage.getItem(key), 'allow');
  }
  dom.window.close();
}
for (const pathname of ['admin.html', 'admin/', 'ask.html', 'suggestions.html', 'submit-writing.html', 'answers.html', 'contact.html', 'own-writing.html', 'index.html?q=private', 'quran.html#private']) {
  const dom = boot('https://ebrahim-ead.github.io/ead/' + pathname), w = dom.window;
  assert.ok(!scripts(w).includes(tag), `${pathname} must not load analytics`);
  dom.window.close();
}
function pages(dir = '.') {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (entry.name.startsWith('.') || ['node_modules', 'assets', 'cloudflare-admin'].includes(entry.name)) return [];
    const name = path.join(dir, entry.name);
    if (entry.isDirectory()) return pages(name);
    return entry.name.endsWith('.html') && entry.name !== 'admin.html' && !/^google[0-9a-f]+\.html$/i.test(entry.name) ? [name] : [];
  });
}
for (const file of pages()) {
  const html = readFileSync(file, 'utf8');
  assert.ok(html.includes('site-shell.js?v=59') || html.includes('clarity-consent.js?v=2'), `${file} has a controller`);
}
for (const file of ['admin.html', 'cloudflare-admin/public/admin/index.html']) assert.doesNotMatch(readFileSync(file, 'utf8'), /clarity-consent|clarity\.ms/);
assert.match(readFileSync('assets/article-feedback.js', 'utf8'), /section\.setAttribute\('data-clarity-mask', 'true'\)/);
assert.match(readFileSync('assets/site-search.js', 'utf8'), /root\.setAttribute\('data-clarity-mask','true'\)/);
assert.match(readFileSync('sw.js', 'utf8'), /clarity-consent\.js\?v=2/);
assert.match(readFileSync('policy.html', 'utf8'), /Microsoft Clarity/);
console.log('Clarity automatic loading, opt-out, privacy exclusions, targeted masks and wiring: OK');
