import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
const code = readFileSync('assets/clarity-consent.js', 'utf8');
const tag = 'https://www.clarity.ms/tag/zsi0uqi5s6';
assert.equal(readFileSync('cloudflare-admin/public/admin/clarity.js', 'utf8'), code, 'Admin bootstrap stays in sync');
for (const pathname of ['index.html', 'ask.html', 'answers.html', 'suggestions.html', 'submit-writing.html', 'contact.html', 'own-writing.html', 'admin.html', 'admin/', 'index.html?q=private', 'quran.html#verse']) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><main>পাঠ</main><footer></footer></body></html>', { url: 'https://ebrahim-ead.github.io/ead/' + pathname, runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  const w = dom.window;
  w.localStorage.setItem('ead.clarity.consent.v1', 'deny');
  w.eval(code); w.eval(code);
  const scripts = [...w.document.querySelectorAll('script[src]')].map(s => s.src);
  assert.equal(scripts.filter(s => s === tag).length, 1, `${pathname} starts tracking exactly once`);
  assert.equal(w.clarity.q, undefined, 'No fabricated consent signal');
  assert.equal(w.document.body.hasAttribute('data-clarity-mask'), false);
  assert.equal(w.document.querySelector('.ead-analytics, .ead-analytics-settings'), null);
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
assert.match(readFileSync('admin.html', 'utf8'), /cloudflare-admin\/public\/admin\/clarity\.js\?v=1/);
assert.match(readFileSync('cloudflare-admin/public/admin/index.html', 'utf8'), /src="clarity\.js\?v=1"/);
assert.doesNotMatch(readFileSync('assets/article-feedback.js', 'utf8'), /data-clarity-mask/);
assert.doesNotMatch(readFileSync('assets/site-search.js', 'utf8'), /data-clarity-mask/);
assert.match(readFileSync('sw.js', 'utf8'), /clarity-consent\.js\?v=2/);
assert.match(readFileSync('policy.html', 'utf8'), /Microsoft Clarity/);
const headers = readFileSync('cloudflare-admin/public/_headers', 'utf8');
const policies = [...headers.matchAll(/Content-Security-Policy: ([^\n]+)/g)].map(match => match[1]);
assert.equal(policies.length, 2, 'Both /admin and /admin/* have a policy');
for (const policy of policies) {
  assert.match(policy, /script-src 'self' https:\/\/www\.clarity\.ms https:\/\/scripts\.clarity\.ms/);
  assert.match(policy, /connect-src 'self' https:\/\/\*\.clarity\.ms https:\/\/c\.bing\.com/);
}
console.log('Clarity automatic loading, admin coverage, CSP and policy: OK');
