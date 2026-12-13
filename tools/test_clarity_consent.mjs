import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
const code = readFileSync('assets/clarity-consent.js', 'utf8');
const key = 'ead.clarity.consent.v1';
const tag = 'https://www.clarity.ms/tag/zsi0uqi5s6';
function boot(url = 'https://ebrahim-ead.github.io/ead/index.html', choice = '') {
  const dom = new JSDOM('<!doctype html><html><head></head><body><main>পাঠ</main><footer><div class="fgrid"><ul></ul></div></footer></body></html>', { url, runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  const w = dom.window;
  if (choice) w.localStorage.setItem(key, choice);
  w.eval(code); w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  return dom;
}
function scripts(w) { return [...w.document.querySelectorAll('script[src]')].map(s => s.src); }
let dom = boot(), w = dom.window;
assert.ok(w.document.querySelector('.ead-analytics:not([hidden])'));
assert.equal(scripts(w).includes(tag), false, 'Clarity is absent until consent');
w.document.querySelector('[data-choice="allow"]').click();
assert.equal(w.localStorage.getItem(key), 'allow');
assert.ok(scripts(w).includes(tag));
assert.equal(w.document.body.getAttribute('data-clarity-mask'), 'true');
assert.equal(w.clarity.q[0][0], 'consentv2');
assert.equal(w.clarity.q[0][1].analytics_Storage, 'granted');
assert.equal(w.clarity.q[0][1].ad_Storage, 'denied');
w.eval(code); assert.equal(scripts(w).filter(s => s === tag).length, 1, 'No duplicate injection');
w.document.cookie = '_clck=private; Path=/';
w.document.querySelector('.ead-analytics-settings').click();
w.document.querySelector('[data-choice="deny"]').click();
assert.equal(w.localStorage.getItem(key), 'deny');
assert.ok(!w.document.cookie.includes('_clck='), 'First-party cookies are expired on withdrawal');
assert.equal(w.clarity.q.at(-1)[1].analytics_Storage, 'denied');
dom.window.close();

dom = boot(undefined, 'deny'); w = dom.window;
assert.ok(!w.document.querySelector('.ead-analytics')); assert.ok(!scripts(w).includes(tag));
assert.ok(w.document.querySelector('.ead-analytics-settings')); dom.window.close();
dom = boot(undefined, 'allow'); w = dom.window;
assert.ok(scripts(w).includes(tag)); assert.equal(w.document.body.dataset.clarityMask, 'true'); dom.window.close();
for (const pathname of ['admin.html', 'admin/', 'ask.html', 'suggestions.html', 'submit-writing.html', 'answers.html', 'contact.html', 'own-writing.html', 'index.html?q=private', 'quran.html#private']) {
  dom = boot('https://ebrahim-ead.github.io/ead/' + pathname, 'allow'); w = dom.window;
  assert.ok(!scripts(w).includes(tag), `${pathname} must not load analytics`);
  if (pathname.startsWith('admin')) assert.ok(!w.document.querySelector('.ead-analytics-settings'));
  else assert.ok(w.document.querySelector('.ead-analytics-settings'));
  dom.window.close();
}
dom = boot('https://ebrahim-ead.github.io/ead/ask.html', 'allow'); w = dom.window;
w.document.cookie = '_clck=private; Path=/';
w.document.querySelector('.ead-analytics-settings').click(); w.document.querySelector('[data-choice="deny"]').click();
assert.ok(!w.document.cookie.includes('_clck=')); assert.equal(w.localStorage.getItem(key), 'deny'); dom.window.close();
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
  assert.ok(html.includes('site-shell.js?v=58') || html.includes('clarity-consent.js?v=1'), `${file} has a controller`);
}
for (const file of ['admin.html', 'cloudflare-admin/public/admin/index.html']) {
  assert.doesNotMatch(readFileSync(file, 'utf8'), /clarity-consent|clarity\.ms/);
}
assert.match(readFileSync('sw.js', 'utf8'), /clarity-consent\.js\?v=1/);
assert.match(readFileSync('policy.html', 'utf8'), /Microsoft Clarity/);
console.log('Clarity consent, privacy exclusions, withdrawal, masking and public-page wiring: OK');
