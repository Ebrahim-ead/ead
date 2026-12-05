#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../cloudflare-admin/public/admin/index.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('../cloudflare-admin/public/admin/admin.js', import.meta.url), 'utf8');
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
const dom = new JSDOM(html, { url: 'https://admin.example.com/admin/', runScripts: 'outside-only' });
const { window } = dom;
window.matchMedia = () => ({ matches: true });
window.scrollTo = () => {};
window.fetch = async (url, options = {}) => {
  calls.push({ url, options });
  const result = url === '/api/auth'
    ? { email: 'admin@example.com' }
    : url === '/api/content/records'
      ? { records: [{ ...record, article: record, pending: null }] }
      : {
          ok: true,
          message: 'পর্যালোচনার জন্য pull request তৈরি হয়েছে।',
          pageUrl: 'https://ebrahim-ead.github.io/ead/ui-smoke-test.html',
          pullRequest: { number: 42, url: 'https://github.com/Ebrahim-ead/ead/pull/42' },
        };
  return {
    ok: true,
    status: 200,
    headers: { get: (name) => name.toLowerCase() === 'content-type' ? 'application/json' : null },
    json: async () => result,
  };
};
window.eval(script);
await new Promise((resolve) => setTimeout(resolve, 0));

assert.equal(window.document.querySelector('#account-email').textContent, 'admin@example.com');
assert.equal(window.document.querySelector('#record-count').textContent, '১');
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

const submitCall = calls.find((call) => call.url === '/api/content/submit');
assert.ok(submitCall, 'the editor posts to the same-origin content API');
assert.equal(submitCall.options.method, 'POST');
assert.equal(JSON.parse(submitCall.options.body).slug, 'ui-smoke-test');
assert.equal(JSON.parse(submitCall.options.body).sections.length, 2);
assert.equal(JSON.parse(submitCall.options.body).references.length, 1);
assert.match(window.document.querySelector('#form-message').textContent, /Pull Request #৪২ খুলুন/);
assert.equal(window.document.querySelector('#submit-button').disabled, false);
console.log('Admin UI: 14 checks passed.');
