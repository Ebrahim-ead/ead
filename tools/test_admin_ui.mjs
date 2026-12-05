#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('../cloudflare-admin/public/admin/admin.js', import.meta.url), 'utf8');
const adminPassword = 'বাংলা-পরীক্ষা-12';
const encodedPassword = encodeURIComponent(adminPassword);
const record = {
  slug: 'saved-editorial-note',
  kind: 'article',
  title: '<img src=x onerror=alert(1)>',
  category: 'দর্শন',
  subtitle: 'আগের উপশিরোনাম',
  excerpt: 'আগের সংক্ষিপ্ত পরিচিতি',
  introduction: 'আগের ভূমিকা',
  sections: [{ heading: 'আগের অধ্যায়', body: 'আগের লেখা' }],
  conclusion: '',
  references: [],
};
const calls = [];
const dom = new JSDOM(html, { url: 'https://ebrahim-ead.github.io/ead/admin.html', runScripts: 'outside-only' });
const { window } = dom;
window.matchMedia = () => ({ matches: true });
window.scrollTo = () => {};
window.fetch = async (url, options = {}) => {
  const fullUrl = new URL(url, window.location.href);
  const headers = new Headers(options.headers || {});
  calls.push({ url: fullUrl.href, options, headers });
  let status = 200;
  let result;
  if (fullUrl.pathname === '/api/auth') {
    if (headers.get('X-Ead-Admin-Token') !== encodedPassword) {
      status = 401;
      result = { error: 'অ্যাডমিন পাসওয়ার্ড সঠিক নয়।' };
    } else result = { email: 'অ্যাডমিন' };
  } else if (fullUrl.pathname === '/api/content/records') {
    result = { records: [{ ...record, article: record, pending: null }] };
  } else if (fullUrl.pathname === '/api/content/submit') {
    result = {
      ok: true,
      message: 'পর্যালোচনার জন্য pull request তৈরি হয়েছে।',
      pageUrl: 'https://ebrahim-ead.github.io/ead/ui-smoke-test.html',
      pullRequest: { number: 42, url: 'https://github.com/Ebrahim-ead/ead/pull/42' },
    };
  } else assert.fail(`Unexpected admin API URL: ${fullUrl.href}`);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => name.toLowerCase() === 'content-type' ? 'application/json' : null },
    json: async () => result,
  };
};
window.eval(script);
await new Promise((resolve) => setTimeout(resolve, 0));

assert.equal(calls.length, 0, 'The panel does not make API requests before a password is entered');
assert.equal(window.document.querySelector('#login-screen').hidden, false);
assert.equal(window.document.querySelector('#admin-app').hidden, true);
assert.equal(window.document.documentElement.dataset.apiOrigin, 'https://ead-content-admin.www-mdrazu55555.workers.dev');
assert.match(html, /name="robots" content="noindex,nofollow,noarchive"/);
assert.match(html, /cloudflare-admin\/public\/admin\/admin\.js/);
assert.match(html, /cloudflare-admin\/public\/admin\/admin\.css/);
assert.equal(new URL('cloudflare-admin/public/admin/admin.js', 'https://ebrahim-ead.github.io/ead/admin.html').pathname, '/ead/cloudflare-admin/public/admin/admin.js');
assert.equal(readFileSync(new URL('../assets/search-index.js', import.meta.url), 'utf8').includes('"u":"admin.html"'), false, 'The private admin entry is absent from site search');
assert.equal(readFileSync(new URL('../sitemap.xml', import.meta.url), 'utf8').includes('/admin.html'), false, 'The private admin entry is absent from the public sitemap');

const loginForm = window.document.querySelector('#login-form');
const loginInput = window.document.querySelector('#login-password');
loginInput.value = 'ছোট';
loginForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 0));
assert.match(window.document.querySelector('#login-status').textContent, /১০–২০ অক্ষরের/);
assert.equal(loginInput.minLength, 10);
assert.equal(loginInput.maxLength, 20);
assert.equal(calls.length, 0, 'A too-short password is rejected before reaching the API');
loginInput.value = '123456789012345678901';
loginForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 0));
assert.match(window.document.querySelector('#login-status').textContent, /১০–২০ অক্ষরের/);
assert.equal(calls.length, 0, 'A password longer than 20 characters is rejected before reaching the API');
loginInput.value = 'wrong-password';
loginForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 0));
assert.match(window.document.querySelector('#login-status').textContent, /পাসওয়ার্ড সঠিক নয়/);
assert.equal(window.document.querySelector('#admin-app').hidden, true, 'An invalid password never unlocks the panel');
assert.equal(calls[0].url, 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/auth');
assert.equal(calls[0].options.credentials, 'omit');
assert.equal(calls[0].options.mode, 'cors');

loginInput.value = adminPassword;
loginForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(window.document.querySelector('#account-email').textContent, 'অ্যাডমিন');
assert.equal(window.document.querySelector('#record-count').textContent, '১');
assert.equal(window.document.querySelector('#login-screen').hidden, true);
assert.equal(window.document.querySelector('#admin-app').hidden, false);
assert.equal(calls[1].headers.get('X-Ead-Admin-Token'), encodedPassword, 'The password travels only in the authentication header');
assert.equal(calls[1].options.body, undefined, 'The authentication password is not copied into a request body');
assert.equal(window.sessionStorage.length, 0, 'The password is not persisted in sessionStorage');
assert.equal(window.localStorage.length, 0, 'The password is not persisted in localStorage');
assert.equal(calls[2].url, 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/content/records');
assert.equal(calls[2].headers.get('X-Ead-Admin-Token'), encodedPassword, 'Protected API calls keep using the in-memory session password');

window.document.querySelector('[data-view="records"]').click();
assert.equal(window.document.querySelectorAll('.record-card').length, 1);
assert.equal(window.document.querySelector('.record-card h2').textContent, record.title);
assert.equal(window.document.querySelector('.record-card img'), null, 'stored title is rendered as text, not markup');
window.document.querySelector('.record-card .button-primary').click();
assert.equal(window.document.querySelector('#editor-view').hidden, false);
assert.equal(window.document.querySelector('#content-form [name="title"]').value, record.title);
assert.equal(window.document.querySelector('#preview-title').textContent, record.title);

window.document.querySelector('[data-kind="page"]').click();
assert.equal(window.document.querySelector('#preview-type').textContent, 'সাধারণ পৃষ্ঠা');
assert.match(window.document.querySelector('#kind-hint').textContent, /নেভিগেশনে স্বয়ংক্রিয়ভাবে/);
window.document.querySelector('[data-kind="article"]').click();

const form = window.document.querySelector('#content-form');
form.elements.namedItem('title').value = 'নতুন UI পরীক্ষার প্রবন্ধ';
form.elements.namedItem('slug').value = 'ui-smoke-test';
form.elements.namedItem('category').value = 'বিজ্ঞান';
form.elements.namedItem('subtitle').value = 'নিরাপদ editor flow';
form.elements.namedItem('excerpt').value = 'প্রশাসন প্যানেলের UI পরীক্ষা।';
form.elements.namedItem('introduction').value = 'পরীক্ষার ভূমিকা।';
form.elements.namedItem('conclusion').value = 'পরীক্ষার উপসংহার।';
const section = window.document.querySelector('.section-card');
section.querySelector('[data-field="heading"]').value = 'প্রথম অধ্যায়';
section.querySelector('[data-field="body"]').value = 'প্রথম অংশ।';
window.document.querySelector('#add-section').click();
const sections = window.document.querySelectorAll('.section-card');
sections[1].querySelector('[data-field="heading"]').value = 'দ্বিতীয় অধ্যায়';
sections[1].querySelector('[data-field="body"]').value = 'দ্বিতীয় অংশ।';
window.document.querySelector('#add-reference').click();
const reference = window.document.querySelector('.reference-card');
reference.querySelector('[data-field="title"]').value = 'একটি উৎস';
reference.querySelector('[data-field="url"]').value = 'https://example.org/source';
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 10));

const submitCall = calls.find((call) => call.url === 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/content/submit');
assert.ok(submitCall, 'the editor posts to the Cloudflare API');
assert.equal(submitCall.options.method, 'POST');
assert.equal(JSON.parse(submitCall.options.body).slug, 'ui-smoke-test');
assert.equal(JSON.parse(submitCall.options.body).sections.length, 2);
assert.equal(JSON.parse(submitCall.options.body).references.length, 1);
assert.equal(submitCall.headers.get('X-Ead-Admin-Token'), encodedPassword);
assert.match(window.document.querySelector('#form-message').textContent, /Pull Request #৪২ খুলুন/);
assert.equal(window.document.querySelector('#submit-button').disabled, false);

window.document.querySelector('#logout-button').click();
assert.equal(window.document.querySelector('#admin-app').hidden, true);
assert.equal(window.document.querySelector('#login-screen').hidden, false);
loginInput.value = 'wrong-after-logout';
loginForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(calls.at(-1).headers.get('X-Ead-Admin-Token'), encodeURIComponent('wrong-after-logout'), 'Logout forgets the prior password and requires a fresh login');

const workerHtml = readFileSync(new URL('../cloudflare-admin/public/admin/index.html', import.meta.url), 'utf8');
const workerDom = new JSDOM(workerHtml, { url: 'https://ead-content-admin.www-mdrazu55555.workers.dev/admin/', runScripts: 'outside-only' });
const workerWindow = workerDom.window;
workerWindow.matchMedia = () => ({ matches: true });
workerWindow.scrollTo = () => {};
const workerCalls = [];
workerWindow.fetch = async (url, options = {}) => {
  workerCalls.push({ url: String(url), options });
  const result = String(url).endsWith('/api/auth') ? { email: 'অ্যাডমিন' } : { records: [] };
  return {
    ok: true,
    status: 200,
    headers: { get: (name) => name.toLowerCase() === 'content-type' ? 'application/json' : null },
    json: async () => result,
  };
};
workerWindow.eval(script);
workerWindow.document.querySelector('#login-password').value = adminPassword;
workerWindow.document.querySelector('#login-form').dispatchEvent(new workerWindow.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(workerWindow.document.querySelector('#admin-app').hidden, false, 'The Worker-hosted admin asset uses the same password gate');
assert.equal(workerCalls[0].url, 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/auth');
assert.equal(workerCalls[0].options.mode, 'same-origin', 'The Worker-hosted admin asset calls its API same-origin');

const staticDom = new JSDOM(html, { url: 'https://ebrahim-ead.github.io/ead/admin.html', runScripts: 'outside-only' });
const staticWindow = staticDom.window;
staticWindow.matchMedia = () => ({ matches: true });
staticWindow.scrollTo = () => {};
staticWindow.fetch = async () => ({
  ok: false,
  status: 404,
  headers: { get: (name) => name.toLowerCase() === 'content-type' ? 'text/html' : null },
});
staticWindow.eval(script);
staticWindow.document.querySelector('#login-password').value = adminPassword;
staticWindow.document.querySelector('#login-form').dispatchEvent(new staticWindow.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 0));
assert.match(staticWindow.document.querySelector('#login-status').textContent, /Worker runtime deploy.*static assets/s, 'A static-only Worker response explains why the API login cannot work');

const adminCss = readFileSync(new URL('../cloudflare-admin/public/admin/admin.css', import.meta.url), 'utf8');
for (const weight of ['400', '600', '700', '800']) {
  const fontFile = `../cloudflare-admin/public/admin/fonts/noto-sans-bengali-${weight}.woff2`;
  assert.ok(adminCss.includes(`fonts/noto-sans-bengali-${weight}.woff2`), `Admin styles register the local Bengali ${weight} font`);
  assert.ok(readFileSync(new URL(fontFile, import.meta.url)).byteLength > 10_000, `The Bengali ${weight} font asset is present`);
}
assert.match(html, /admin\.css\?v=2/, 'Admin UI styles use a cache-busting version after the redesign');
assert.match(html, /admin\.js\?v=4/, 'The login policy update uses a fresh script cache version');
console.log('Admin UI smoke checks passed.');
