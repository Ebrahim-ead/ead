#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../suggestions.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('../assets/suggestions.js', import.meta.url), 'utf8');
const { window } = new JSDOM(html, {
  url: 'https://ebrahim-ead.github.io/ead/suggestions.html',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const calls = [];
let response = { ok: true, status: 201, json: async () => ({ ok: true }) };
window.fetch = async (url, options) => {
  calls.push({ url: String(url), options });
  return response;
};
window.eval(script);
const form = window.document.querySelector('#suggestion-form');
const button = window.document.querySelector('#suggestion-submit');
const status = window.document.querySelector('#suggestion-status');
assert.ok(form, 'The public suggestions page contains an accessible form');
assert.equal(form.elements.namedItem('name').required, false, 'Name is optional');
assert.equal(form.elements.namedItem('contact').required, false, 'Contact details are optional');
assert.equal(form.elements.namedItem('kind').required, true, 'Visitors choose an improvement or problem report');
assert.equal(form.elements.namedItem('body').required, true, 'A message is required');
assert.equal(form.elements.namedItem('body').minLength, 8, 'The browser enforces the server minimum message length');
assert.equal(form.elements.namedItem('body').maxLength, 5000, 'The browser enforces the server maximum message length');
assert.match(window.document.querySelector('.submission-policy').textContent, /শুধু সাইটের Admin পড়বেন/);
assert.match(window.document.querySelector('.submission-policy').textContent, /কোনো public পাতা/);
assert.equal(window.document.querySelector('footer a[href="suggestions.html"]')?.textContent, 'পরামর্শ', 'The public form page links to its own footer entry');

form.elements.namedItem('kind').value = 'problem';
form.elements.namedItem('name').value = '';
form.elements.namedItem('contact').value = '';
form.elements.namedItem('body').value = 'সার্চ খুলতে সমস্যা হচ্ছে।';
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(calls.length, 1, 'A valid suggestion is sent once');
assert.equal(calls[0].url, 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/suggestions');
assert.equal(calls[0].options.method, 'POST');
assert.equal(calls[0].options.mode, 'cors');
assert.equal(calls[0].options.credentials, 'omit');
assert.equal(calls[0].options.cache, 'no-store');
assert.equal(calls[0].options.headers['Content-Type'], 'application/json');
assert.deepEqual(JSON.parse(calls[0].options.body), {
  kind: 'problem', name: '', contact: '', body: 'সার্চ খুলতে সমস্যা হচ্ছে।', honeypot: '',
});
assert.equal(button.disabled, false, 'The submit button becomes available after the request');
assert.equal(form.elements.namedItem('body').value, '', 'A successful submission clears the message form');
assert.equal(status.dataset.tone, 'success');
assert.match(status.textContent, /ব্যক্তিগত Admin ইনবক্সে জমা হয়েছে/);
assert.match(status.textContent, /public সাইটে প্রকাশ হবে না/);

form.elements.namedItem('kind').value = 'improvement';
form.elements.namedItem('name').value = 'নাম ঐচ্ছিক নয়, তবে দেওয়া যেতে পারে';
form.elements.namedItem('contact').value = 'reader@example.org';
form.elements.namedItem('body').value = 'বিষয়ভিত্তিক সূচি যোগ করলে সুবিধা হবে।';
response = { ok: false, status: 400, json: async () => ({ error: 'বার্তাটি আট অক্ষরের বেশি লিখুন।' }) };
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(calls.length, 2, 'A follow-up attempt can be made after an error');
assert.equal(status.dataset.tone, 'error');
assert.match(status.textContent, /বার্তাটি আট অক্ষরের বেশি লিখুন/);
assert.equal(form.elements.namedItem('body').value, 'বিষয়ভিত্তিক সূচি যোগ করলে সুবিধা হবে।', 'Failed submissions keep the visitor’s draft in the form');

response = { ok: false, status: 503, json: async () => ({ error: 'D1 সংযোগ নেই।' }) };
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(calls.length, 3, 'Visitors can retry when the backend is unavailable');
assert.match(status.textContent, /D1 সংযোগ নেই/);

window.close();
console.log('Private suggestions public-form UI checks passed.');
