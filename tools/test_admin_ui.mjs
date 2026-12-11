#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
const workerAdminHtml = readFileSync(new URL('../cloudflare-admin/public/admin/index.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('../cloudflare-admin/public/admin/admin.js', import.meta.url), 'utf8');
const adminPassword = 'বাংলা-পরীক্ষা-12';
const encodedPassword = encodeURIComponent(adminPassword);
const record = {
  slug: 'saved-editorial-note',
  kind: 'article',
  status: 'published',
  updatedAt: '2026-10-30T12:00:00.000Z',
  title: '<img src=x onerror=alert(1)>',
  category: 'দর্শন',
  subtitle: 'আগের উপশিরোনাম',
  excerpt: 'আগের সংক্ষিপ্ত পরিচিতি',
  introduction: 'আগের ভূমিকা',
  sections: [{ heading: 'আগের অধ্যায়', body: 'আগের লেখা' }],
  conclusion: '',
  references: [],
};
const draftRecord = {
  ...record,
  slug: 'admin-draft-to-delete',
  status: 'draft',
  title: 'প্রকাশ না করা খসড়া',
};
const priorVersion = {
  id: 7,
  slug: record.slug,
  kind: 'article',
  title: 'পূর্বে সংরক্ষিত শিরোনাম',
  status: 'draft',
  createdAt: '2026-10-29T12:00:00.000Z',
  article: {
    ...record,
    title: 'পূর্বে সংরক্ষিত শিরোনাম',
    status: undefined,
    updatedAt: undefined,
    excerpt: 'পূর্ব সংস্করণের সংক্ষিপ্ত পরিচিতি',
    introduction: 'পূর্ব সংস্করণের ভূমিকা।',
  },
};
let libraryRecords = [record, draftRecord];
let maintenanceUntil = null;
let maintenanceStart = null;
let maintenanceReasonValue = '';
let reasonAvailable = true;
const maintenanceSignals = [];
let scheduleAvailable = true;
let confirmChoice = false;
const confirmPrompts = [];
const calls = [];
const feedbackComment = {
  id: 'comment-1234567890', slug: 'bible-alcohol', name: '<img src=x onerror=alert(1)>',
  body: 'প্রাসঙ্গিক <script>alert(1)</script> মন্তব্য', status: 'pending', createdAt: '2026-10-30T12:00:00.000Z',
};
const feedbackQuestion = {
  id: 'question-1234567890', name: 'প্রশ্নকারী', contact: 'private@example.org', topic: 'দর্শন',
  religiousIdentity: 'ব্যক্তিগত পরিচয়', question: 'একটি বিস্তারিত পাঠক-প্রশ্ন।', answer: '',
  status: 'pending', createdAt: '2026-10-30T12:00:00.000Z',
};
const feedbackSubmission = {
  id: '12345678-1234-4234-8234-123456789abc', slug: `reader-${'b'.repeat(32)}`,
  authorName: 'পাঠক লেখক', contact: 'reader.private@example.org', title: 'পাঠকের জমা লেখা',
  category: 'দর্শন', excerpt: 'একটি পরিষ্কার সংক্ষিপ্ত পরিচিতি।',
  body: 'একটি দীর্ঘ পাঠক-লেখার preview এখানে দেখা যাবে।', sources: 'একটি ব্যক্তিগত উৎস-নোট।',
  publicationConsent: true, status: 'pending', reviewerFeedback: '', createdAt: '2026-10-30T12:00:00.000Z',
};
let feedbackSuggestion = {
  id: '12345678-90ab-cdef-1234-567890abcdef', kind: 'problem', name: 'পরীক্ষার পাঠক', contact: 'private@example.org',
  body: 'সার্চ খুলতে একটি সমস্যা হচ্ছে <img src=x onerror=alert(1)>',
  status: 'pending', createdAt: '2026-10-30T13:00:00.000Z', dismissedAt: null,
};
const bulkSuggestion = {
  ...feedbackSuggestion,
  id: '22345678-90ab-cdef-1234-567890abcdef',
  kind: 'suggestion',
  body: 'bulk moderation পরীক্ষা',
  status: 'pending',
  dismissedAt: null,
};
const activityEvents = [{
  id: 1, action: 'content.published', entityType: 'content', entityKey: '<img src=x onerror=alert(1)>',
  actor: 'admin', createdAt: '2026-10-31T00:00:00.000Z',
}];
let includeBulkSuggestion = false;
let throttleLogin = false;
const dom = new JSDOM(html, { url: 'https://ebrahim-ead.github.io/ead/admin.html', runScripts: 'outside-only' });
const { window } = dom;
if (window.HTMLDialogElement) {
  window.HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };
}
window.matchMedia = () => ({ matches: true });
window.scrollTo = () => {};
window.BroadcastChannel = class { constructor(name) { this.name = name; } postMessage(message) { maintenanceSignals.push({ name: this.name, message }); } close() {} };
window.confirm = (message) => { confirmPrompts.push(message); return confirmChoice; };
window.fetch = async (url, options = {}) => {
  const fullUrl = new URL(url, window.location.href);
  const headers = new Headers(options.headers || {});
  calls.push({ url: fullUrl.href, options, headers });
  let status = 200;
  let result;
  if (fullUrl.pathname === '/api/auth') {
    if (throttleLogin) { status = 429; result = { error: 'অনেক অনুরোধ এসেছে। এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন।' }; }
    else if (headers.get('X-Ead-Admin-Token') !== encodedPassword) {
      status = 401;
      result = { error: 'অ্যাডমিন পাসওয়ার্ড সঠিক নয়।' };
    } else result = { email: 'অ্যাডমিন' };
  } else if (fullUrl.pathname === '/api/content/maintenance-history') {
    result = { events: [] };
  } else if (fullUrl.pathname === '/api/content/maintenance') {
    if (options.method === 'POST') { const data = JSON.parse(options.body); maintenanceUntil = data.until; maintenanceStart = data.startAt; maintenanceReasonValue = data.reason || ''; }
    result = { active: !!maintenanceUntil && !maintenanceStart, scheduled: !!maintenanceStart, startAt: maintenanceStart, until: maintenanceUntil, scheduleAvailable, reasonAvailable, reason: maintenanceReasonValue, historyAvailable: true };
  } else if (fullUrl.pathname === '/api/content/records') {
    result = { records: libraryRecords.map((item) => ({ ...item, article: { ...item } })) };
  } else if (fullUrl.pathname === '/api/content/health') {
    result = {
      status: 'ready', schemaVersion: '0006', expectedTableCount: 8, presentTableCount: 8,
      missingTables: [], missingTriggers: [], backup: { status: 'not_monitored' },
      database: { expectedName: 'eadd1', expectedId: 'd63b188d-43d4-406f-9473-b0413217b2b3', configuredName: 'eadd1', configuredId: 'd63b188d-43d4-406f-9473-b0413217b2b3', identityStatus: 'configured' },
    };
  } else if (fullUrl.pathname === '/api/content/security-log') {
    result = { events: [{ type: 'invalid_password', ip: '<img src=x>', country: 'BD', browser: 'Chrome', os: 'Android', attempts: 2, lastSeen: '2026-10-30T12:00:00.000Z' }] };
  } else if (fullUrl.pathname === '/api/content/activity') {
    result = { events: activityEvents.map((event) => ({ ...event })) };
  } else if (fullUrl.pathname === '/api/content/versions') {
    result = fullUrl.searchParams.has('id')
      ? { version: { ...priorVersion } }
      : { versions: [{ ...priorVersion, article: undefined }] };
  } else if (fullUrl.pathname === '/api/content/delete') {
    const { slug } = JSON.parse(options.body);
    const existing = libraryRecords.find((item) => item.slug === slug);
    if (!existing) {
      status = 404;
      result = { error: 'খসড়াটি পাওয়া যায়নি।' };
    } else {
      const deletedStatus = existing.status;
      libraryRecords = libraryRecords.filter((item) => item.slug !== slug);
      result = {
        ok: true,
        slug,
        status: deletedStatus,
        message: deletedStatus === 'published'
          ? 'প্রকাশিত কনটেন্টটি সাইট থেকে সরিয়ে স্থায়ীভাবে মুছে ফেলা হয়েছে।'
          : 'খসড়াটি স্থায়ীভাবে মুছে ফেলা হয়েছে।',
      };
    }
  } else if (fullUrl.pathname === '/api/feedback/comments') {
    result = { comments: [{ ...feedbackComment }] };
  } else if (fullUrl.pathname === '/api/feedback/questions') {
    result = { questions: [{ ...feedbackQuestion }] };
  } else if (fullUrl.pathname === '/api/feedback/submissions') {
    result = { submissions: [{ ...feedbackSubmission }] };
  } else if (fullUrl.pathname === '/api/feedback/suggestions') {
    result = { suggestions: [{ ...feedbackSuggestion }, ...(includeBulkSuggestion ? [{ ...bulkSuggestion }] : [])] };
  } else if (fullUrl.pathname === '/api/feedback/comments/moderate') {
    result = { ok: true, comment: JSON.parse(options.body) };
  } else if (fullUrl.pathname === '/api/feedback/questions/moderate') {
    result = { ok: true, question: { ...JSON.parse(options.body), updatedAt: '2026-10-31T00:00:00.000Z' } };
  } else if (fullUrl.pathname === '/api/feedback/suggestions/moderate') {
    const submitted = JSON.parse(options.body);
    if (submitted.id === feedbackSuggestion.id) {
      feedbackSuggestion = { ...feedbackSuggestion, ...submitted, status: 'dismissed', dismissedAt: '2026-10-31T00:00:00.000Z' };
      result = { ok: true, suggestion: { ...feedbackSuggestion } };
    } else {
      Object.assign(bulkSuggestion, submitted, { status: 'dismissed', dismissedAt: '2026-10-31T00:00:00.000Z' });
      result = { ok: true, suggestion: { ...bulkSuggestion } };
    }
  } else if (fullUrl.pathname === '/api/feedback/submissions/moderate') {
    const submitted = JSON.parse(options.body);
    result = { ok: true, submission: {
      ...feedbackSubmission,
      ...submitted,
      status: submitted.status || feedbackSubmission.status,
      reviewerFeedback: submitted.feedback ?? feedbackSubmission.reviewerFeedback,
      updatedAt: '2026-10-31T00:00:00.000Z',
      moderatedAt: submitted.status ? '2026-10-31T00:00:00.000Z' : null,
      publishedAt: submitted.status === 'approved' ? '2026-10-31T00:00:00.000Z' : null,
    } };
  } else if (fullUrl.pathname === '/api/content/submit') {
    const submitted = JSON.parse(options.body);
    result = {
      ok: true,
      message: submitted.status === 'published' ? 'কনটেন্ট প্রকাশিত হয়েছে।' : 'খসড়া সংরক্ষিত হয়েছে—প্রকাশ না করা পর্যন্ত এটি পাঠকেরা দেখতে পারবেন না।',
      ...(submitted.status === 'published' ? { contentUrl: `https://ebrahim-ead.github.io/ead/own-writing.html?slug=${submitted.article.slug}` } : {}),
      record: { ...record, ...submitted.article, updatedAt: '2026-10-31T00:00:00.000Z', article: submitted.article, status: submitted.status },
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
assert.match(html, /প্রবন্ধ সংকলনের নিয়মিত তালিকায় যুক্ত হবে/, 'The Admin explains that published articles join the regular collection');
assert.doesNotMatch(html, /public site-এর নিজস্ব লেখা পাতায়/, 'The Admin no longer describes published articles as a separate own-writing section');
assert.match(html, /name="color-scheme" content="dark"/, 'The Admin document forces a dark color scheme');
assert.match(html, /data-theme="dark"/, 'The Admin document does not read a browser theme preference');
const adminStyles = readFileSync(new URL('../cloudflare-admin/public/admin/admin.css', import.meta.url), 'utf8');
const loginStyles = readFileSync(new URL('../cloudflare-admin/public/admin/login.css', import.meta.url), 'utf8');
assert.match(html, /href="cloudflare-admin\/public\/admin\/login\.css\?v=3"/, 'GitHub Pages loads the login stylesheet from the deployed asset directory');
assert.equal(new URL('cloudflare-admin/public/admin/login.css?v=3', 'https://ebrahim-ead.github.io/ead/admin.html').pathname, '/ead/cloudflare-admin/public/admin/login.css');
assert.match(loginStyles, /\.admin-login\s*\{/, 'The login stylesheet contains the full-screen login layout');
assert.match(adminStyles, /Permanent Night theme/);
assert.match(adminStyles, /\.sidebar\.is-nav-open \.side-nav\s*\{\s*display: grid;/, 'Compact navigation expands as a full grid instead of clipping links');
assert.match(adminStyles, /@media \(max-width: 900px\)[\s\S]*?\.nav-toggle \{\s*display: inline-flex;/, 'A visible menu control replaces the cramped tablet navigation');
assert.match(adminStyles, /@media \(max-width: 480px\)[\s\S]*?\.side-nav \{\s*grid-template-columns: minmax\(0, 1fr\);/, 'Phone navigation uses full-width touch targets');
assert.match(adminStyles, /\.suggestion-review-card\s*\{/, 'Private suggestions have a distinct, reusable inbox-card style');
assert.match(adminStyles, /\.review-queue-grid[\s\S]*?grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/, 'The moderation queue uses a responsive three-card dashboard layout');
assert.match(adminStyles, /\.full-preview-paragraph[\s\S]*?overflow-wrap: anywhere/, 'Long Bengali reader-preview paragraphs can wrap within a narrow viewport');
assert.match(adminStyles, /\.feedback-select[\s\S]*?min-height: 44px/, 'Bulk-selection labels provide keyboard and touch-sized hit areas');
assert.match(adminStyles, /\.admin-dialog[\s\S]*?max-width: calc\(100vw - 24px\)/, 'Preview and history dialogs fit within phone viewports');
assert.match(html, /id="review-queue-title"/);
assert.match(html, /id="nav-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="admin-side-nav"/, 'The compact Admin navigation starts collapsed and exposes its controlled menu');
assert.match(html, /id="admin-side-nav"/, 'The mobile menu has a stable accessible target');
assert.match(html, /data-view="suggestions"/, 'The Admin sidebar links to the private suggestion inbox');
assert.match(html, /id="suggestions-view"/, 'Admin includes a dedicated private suggestion view');
assert.match(html, /id="suggestion-pending-count"/, 'The sidebar shows the pending private-suggestion count');
assert.match(html, /data-review-view="comments"/);
assert.match(html, /data-review-view="questions"/);
assert.match(html, /data-review-view="submissions"/);
assert.match(html, /id="overview-refresh-feedback"/);
assert.match(html, /id="autosave-status"/, 'Editor announces local draft autosave state');
assert.match(html, /id="content-preview-dialog"/, 'Admin includes a full reader-facing preview dialog');
assert.match(html, /id="version-history-dialog"/, 'Admin includes saved-content version history and rollback UI');
assert.match(html, /id="comments-bulk-approve"/, 'Comments have explicit safe bulk moderation controls');
assert.match(html, /id="questions-bulk-reject"/, 'Questions expose bulk reject but not answerless bulk approval');
assert.match(html, /id="submissions-bulk-approve"/, 'Reader submissions expose consent-checked bulk approval');
assert.equal(html.replaceAll('cloudflare-admin/public/admin/', ''), workerAdminHtml, 'GitHub Pages and Worker Admin entry points keep identical UI markup');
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
throttleLogin = true;
loginInput.value = adminPassword;
loginForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 0));
assert.match(window.document.querySelector('#login-status').textContent, /এক মিনিট অপেক্ষা/, 'Rate limits explain how long to wait');
assert.equal(window.document.querySelector('#admin-app').hidden, true);
throttleLogin = false;

loginInput.value = adminPassword;
loginForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(window.document.querySelector('#account-email').textContent, 'অ্যাডমিন');
assert.equal(window.document.querySelector('#record-count').textContent, '২');
assert.equal(window.document.querySelector('#login-screen').hidden, true);
assert.equal(window.document.querySelector('#admin-app').hidden, false);
assert.equal(calls[2].headers.get('X-Ead-Admin-Token'), encodedPassword, 'The password travels only in the authentication header');
assert.equal(calls[2].options.body, undefined, 'The authentication password is not copied into a request body');
assert.equal(window.sessionStorage.length, 0, 'The password is not persisted in sessionStorage');
assert.equal(window.localStorage.length, 0, 'The password is not persisted in localStorage');
assert.equal(calls[3].url, 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/content/records');
assert.equal(calls[3].headers.get('X-Ead-Admin-Token'), encodedPassword, 'Protected API calls keep using the in-memory session password');
window.document.querySelector('[data-view="maintenance"]').click();
assert.equal(window.document.querySelector('#maintenance-view').hidden, false, 'Maintenance has a dedicated section');
await new Promise(resolve => setTimeout(resolve, 0));
assert.match(window.document.querySelector('#maintenance-status').textContent, /বর্তমানে চালু/);
const maintenanceInput = window.document.querySelector('#maintenance-until');
const future = new Date(Date.now() + 86400000);
const localTime = new Date(future.getTime() - future.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
maintenanceInput.value = localTime;
confirmChoice = true;
window.document.querySelector('#maintenance-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(maintenanceUntil, new Date(localTime).toISOString(), 'The local time is converted to an absolute UTC timestamp');
assert.match(window.document.querySelector('#maintenance-status').textContent, /সাময়িক বন্ধ/);
window.document.querySelector('#maintenance-disable').click();
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(maintenanceUntil, null, 'Release clears the scheduled end');
assert.match(window.document.querySelector('#maintenance-status').textContent, /বর্তমানে চালু/);
const startDate = new Date(Date.now() + 3600000);
const startLocal = new Date(startDate.getTime() - startDate.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
window.document.querySelector('#maintenance-start').value = startLocal;
window.document.querySelector('#maintenance-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(maintenanceStart, new Date(startLocal).toISOString(), 'Scheduled local start is stored in UTC');
assert.match(window.document.querySelector('#maintenance-status').textContent, /বন্ধ হবে/);
window.document.querySelector('#maintenance-disable').click();
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(maintenanceStart, null, 'Release cancels a future schedule');
scheduleAvailable = false;
window.document.querySelector('#maintenance-refresh').click();
await new Promise(resolve => setTimeout(resolve, 0));
window.document.querySelector('#maintenance-start').value = startLocal;
const writesBefore = calls.filter(call => call.url.endsWith('/api/content/maintenance') && call.options.method === 'POST').length;
window.document.querySelector('#maintenance-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
assert.match(window.document.querySelector('#maintenance-status').textContent, /migration 0008/);
assert.equal(calls.filter(call => call.url.endsWith('/api/content/maintenance') && call.options.method === 'POST').length, writesBefore, 'An older Worker cannot accidentally turn a future schedule into an immediate closure');
scheduleAvailable = true;
window.document.querySelector('#maintenance-refresh').click();
await new Promise(resolve => setTimeout(resolve, 0));
window.document.querySelector('#maintenance-start').value = localTime;
window.document.querySelector('#maintenance-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
assert.match(window.document.querySelector('#maintenance-status').textContent, /চালুর সময়ের আগে/);
const durationButton = window.document.querySelector('[data-maintenance-duration="120"]');
durationButton.click();
assert.equal(durationButton.getAttribute('aria-pressed'), 'true', 'Duration selection is accessible');
assert.equal(window.document.querySelector('#maintenance-start').value, '', 'Immediate duration clears any scheduled start');
window.document.querySelector('#maintenance-reason').value = 'রক্ষণাবেক্ষণ';
const clickedAt = Date.now();
window.document.querySelector('#maintenance-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise(resolve => setTimeout(resolve, 0));
assert.ok(Math.abs(Date.parse(maintenanceUntil) - clickedAt - 120 * 60000) < 3000, 'Duration starts at the click, not when the page opened');
assert.equal(maintenanceReasonValue, 'রক্ষণাবেক্ষণ');
assert.ok(maintenanceSignals.some(item => item.name === 'ead-maintenance-updates' && item.message === 'changed'), 'Same-origin tabs are notified immediately');
window.document.querySelector('#maintenance-disable').click();
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(maintenanceReasonValue, '');
const futureStart = window.document.querySelector('#maintenance-start');
futureStart.value = startLocal;
futureStart.dispatchEvent(new window.Event('input', { bubbles: true }));
window.document.querySelector('[data-maintenance-end="60"]').click();
assert.equal(Date.parse(window.document.querySelector('#maintenance-until').value) - Date.parse(startLocal), 3600000, 'End shortcut is relative to a scheduled start');
reasonAvailable = false;
window.document.querySelector('#maintenance-refresh').click();
await new Promise(resolve => setTimeout(resolve, 0));
window.document.querySelector('#maintenance-reason').value = 'পরীক্ষা';
const beforeReasonWrites = calls.filter(call => call.url.endsWith('/api/content/maintenance') && call.options.method === 'POST').length;
window.document.querySelector('#maintenance-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
assert.match(window.document.querySelector('#maintenance-status').textContent, /migration 0010/);
assert.equal(calls.filter(call => call.url.endsWith('/api/content/maintenance') && call.options.method === 'POST').length, beforeReasonWrites, 'Cannot silently discard the public reason on an older Worker');
window.document.querySelector('#maintenance-reason').value = '';
reasonAvailable = true;
window.document.querySelector('[data-view="overview"]').click();
confirmChoice = false;
assert.equal(window.document.querySelector('#overview-view').hidden, false, 'After login the admin opens on its dashboard');
assert.equal(window.document.querySelector('#editor-view').hidden, true, 'The editor is not the initial dashboard screen');
const mobileNavToggle = window.document.querySelector('#nav-toggle');
mobileNavToggle.click();
assert.equal(mobileNavToggle.getAttribute('aria-expanded'), 'true', 'The compact menu announces its expanded state');
assert.equal(window.document.querySelector('.sidebar').classList.contains('is-nav-open'), true, 'The compact menu opens on request');
window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
assert.equal(mobileNavToggle.getAttribute('aria-expanded'), 'false', 'Escape closes the compact menu');
assert.equal(window.document.activeElement, mobileNavToggle, 'Closing the compact menu restores keyboard focus');
mobileNavToggle.click();
window.document.querySelector('.workspace').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
assert.equal(mobileNavToggle.getAttribute('aria-expanded'), 'false', 'Tapping outside the compact menu closes it');
assert.equal(window.document.querySelector('#overview-total').textContent, '২');
assert.equal(window.document.querySelector('#overview-articles').textContent, '২');
assert.equal(window.document.querySelector('#overview-draft-count').textContent, '১');
assert.equal(window.document.querySelector('#connection-card').dataset.state, 'connected');
assert.equal(window.document.querySelectorAll('#overview-records .overview-record').length, 2);
assert.equal(window.document.querySelectorAll('#overview-drafts .overview-draft-item').length, 1, 'The dashboard exposes an unpublished draft');
assert.equal(window.document.querySelector('#overview-drafts .overview-draft-item button:last-child').textContent, 'মুছুন', 'The dashboard draft card offers deletion');
assert.equal(window.document.querySelector('#overview-pending-comments').textContent, '১', 'The review queue shows pending comments');
assert.equal(window.document.querySelector('#overview-pending-questions').textContent, '১', 'The review queue shows pending questions');
assert.equal(window.document.querySelector('#overview-pending-submissions').textContent, '১', 'The review queue shows pending reader writing');
assert.equal(window.document.querySelector('#suggestion-pending-count').textContent, '১', 'The Admin sidebar counts new private suggestions');
assert.equal(window.document.querySelector('#review-queue-total').textContent, '৩টি অপেক্ষমাণ', 'The dashboard summarizes its comment, question, and reader-writing review queue');
assert.match(window.document.querySelector('#review-queue-status').textContent, /৩টি পাঠক-প্রতিক্রিয়া/);
const feedbackCallsBeforeRefresh = calls.filter((call) => /\/api\/feedback\/(comments|questions|submissions)\?status=all$/.test(new URL(call.url).pathname + new URL(call.url).search)).length;
window.document.querySelector('#overview-refresh-feedback').click();
await new Promise((resolve) => setTimeout(resolve, 10));
const feedbackCallsAfterRefresh = calls.filter((call) => /\/api\/feedback\/(comments|questions|submissions)\?status=all$/.test(new URL(call.url).pathname + new URL(call.url).search)).length;
assert.equal(feedbackCallsAfterRefresh - feedbackCallsBeforeRefresh, 3, 'Dashboard refresh reloads all three review queues');
const activityCallsBeforeOpen = calls.filter((call) => new URL(call.url).pathname === '/api/content/activity').length;
window.document.querySelector('[data-view="activity"]').click();
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(window.document.querySelector('#activity-view').hidden, false, 'Admin can open the private activity-log panel');
assert.equal(calls.filter((call) => new URL(call.url).pathname === '/api/content/activity').length, activityCallsBeforeOpen + 1, 'Opening the activity panel fetches its protected event list');
const activityCall = calls.filter((call) => new URL(call.url).pathname === '/api/content/activity').at(-1);
assert.equal(activityCall.headers.get('X-Ead-Admin-Token'), encodedPassword, 'The activity endpoint uses the in-memory admin session');
assert.equal(window.document.querySelectorAll('#activity-list .activity-item').length, 1, 'The Admin panel renders a recent activity event');
assert.match(window.document.querySelector('.activity-item-title').textContent, /কনটেন্ট প্রকাশ/);
assert.equal(window.document.querySelector('.activity-item img'), null, 'Untrusted activity identifiers are rendered as text, not markup');
assert.match(window.document.querySelector('.activity-item-entity').textContent, /<img src=x/);
const activityCallsBeforeRefresh = calls.filter((call) => new URL(call.url).pathname === '/api/content/activity').length;
window.document.querySelector('#activity-refresh').click();
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(calls.filter((call) => new URL(call.url).pathname === '/api/content/activity').length, activityCallsBeforeRefresh + 1, 'The activity refresh button reloads the protected list');
window.document.querySelector('[data-view="security"]').click();
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(window.document.querySelector('#security-view').hidden, false);
assert.match(window.document.querySelector('#security-list').textContent, /ভুল পাসওয়ার্ড/);
assert.match(window.document.querySelector('#security-list').textContent, /<img src=x>/);
assert.equal(window.document.querySelector('#security-list img'), null, 'Security metadata renders as text');
const securityCall = calls.filter((call) => new URL(call.url).pathname === '/api/content/security-log').at(-1);
assert.equal(securityCall.headers.get('X-Ead-Admin-Token'), encodedPassword);
window.document.querySelector('[data-review-view="comments"]').click();
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(window.document.querySelector('#comments-view').hidden, false, 'Admin can open comment moderation');
assert.equal(window.document.querySelectorAll('#comments-list .comment-review-card').length, 1, 'Pending comments appear in the moderation inbox');
assert.equal(window.document.querySelector('#comment-pending-count').textContent, '১', 'The sidebar reports the pending comment count');
assert.equal(window.document.querySelector('.comment-review-card .feedback-message').textContent, feedbackComment.body, 'Untrusted comment text is rendered literally in Admin');
assert.equal(window.document.querySelector('.comment-review-card img'), null, 'Comment text cannot inject Admin HTML');
assert.equal(window.document.querySelector('.comment-review-card script'), null, 'Comment text cannot inject an Admin script');
assert.equal(window.document.querySelector('.feedback-article-link').href, 'https://ebrahim-ead.github.io/ead/bible-alcohol.html', 'The moderation card links to the correct static article');
window.document.querySelector('#comment-search').value = 'প্রাসঙ্গিক';
window.document.querySelector('#comment-search').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#comments-list .comment-review-card').length, 1, 'Comment search matches Bengali message text');
window.document.querySelector('#comment-search').value = 'কোনো-মিল-নেই';
window.document.querySelector('#comment-search').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#comments-list .comment-review-card').length, 0, 'Comment search can narrow the visible review set');
assert.equal(window.document.querySelector('#comments-bulk-toolbar').hidden, true, 'Bulk actions hide when no comment matches the active search');
window.document.querySelector('#comment-search').value = '';
window.document.querySelector('#comment-search').dispatchEvent(new window.Event('input', { bubbles: true }));
const commentApprove = [...window.document.querySelectorAll('#comments-list button')].find((button) => button.textContent.includes('অনুমোদন'));
commentApprove.click();
await new Promise((resolve) => setTimeout(resolve, 10));
const commentModerationCall = calls.find((call) => call.url.endsWith('/api/feedback/comments/moderate'));
assert.equal(commentModerationCall.headers.get('X-Ead-Admin-Token'), encodedPassword, 'Comment moderation remains authenticated');
assert.deepEqual(JSON.parse(commentModerationCall.options.body), { id: feedbackComment.id, status: 'approved' });
assert.match(window.document.querySelector('#comments-status').textContent, /প্রকাশিত হয়েছে/);
assert.equal(window.document.querySelector('#comment-pending-count').textContent, '০', 'Approving a comment decrements the pending count');
assert.equal(window.document.querySelector('#overview-pending-comments').textContent, '০', 'The dashboard review queue updates after comment moderation');
assert.equal(window.document.querySelector('#review-queue-total').textContent, '২টি অপেক্ষমাণ', 'The dashboard recalculates the total review count');
window.document.querySelector('#comment-filter').value = 'approved';
window.document.querySelector('#comment-filter').dispatchEvent(new window.Event('change', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#comments-list .comment-review-card').length, 1, 'Approved comments can be reviewed with the status filter');
window.document.querySelector('#comments-select-all').click();
assert.equal(window.document.querySelector('#comments-selected-count').textContent.includes('১টি নির্বাচিত'), true, 'Select-all selects only visible comments');
const commentCallsBeforeBulk = calls.filter((call) => call.url.endsWith('/api/feedback/comments/moderate')).length;
window.document.querySelector('#comments-bulk-reject').click();
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(calls.filter((call) => call.url.endsWith('/api/feedback/comments/moderate')).length, commentCallsBeforeBulk, 'Canceling bulk moderation leaves every selected comment unchanged');
confirmChoice = true;
window.document.querySelector('#comments-bulk-reject').click();
await new Promise((resolve) => setTimeout(resolve, 10));
confirmChoice = false;
const bulkCommentCall = calls.filter((call) => call.url.endsWith('/api/feedback/comments/moderate')).at(-1);
assert.deepEqual(JSON.parse(bulkCommentCall.options.body), { id: feedbackComment.id, status: 'rejected' }, 'Bulk comment moderation submits explicit IDs and status');
assert.match(window.document.querySelector('#comments-status').textContent, /১টি item-এ প্রত্যাখ্যান সম্পন্ন/);

window.document.querySelector('[data-view="overview"]').click();
window.document.querySelector('[data-review-view="questions"]').click();
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(window.document.querySelector('#questions-view').hidden, false, 'Dashboard review shortcuts open the reader-question inbox');
assert.equal(window.document.querySelector('#question-filter').value, 'pending', 'Dashboard review shortcuts select pending questions');
assert.equal(window.document.querySelectorAll('#questions-list .question-review-card').length, 1, 'Pending questions appear in the moderation inbox');
assert.equal(window.document.querySelector('#question-pending-count').textContent, '১', 'The sidebar reports the pending question count');
assert.match(window.document.querySelector('.feedback-private-meta').textContent, /private@example\.org/);
assert.match(window.document.querySelector('.feedback-private-meta').textContent, /ব্যক্তিগত পরিচয়/);
window.document.querySelector('#question-search').value = 'দর্শন';
window.document.querySelector('#question-search').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#questions-list .question-review-card').length, 1, 'Question search matches its subject text');
window.document.querySelector('#question-search').value = 'not-found';
window.document.querySelector('#question-search').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#questions-list .question-review-card').length, 0, 'Question search supports an empty-result state');
window.document.querySelector('#question-search').value = '';
window.document.querySelector('#question-search').dispatchEvent(new window.Event('input', { bubbles: true }));
const questionCard = window.document.querySelector('.question-review-card');
const answerField = questionCard.querySelector('.feedback-answer');
const publishAnswer = [...questionCard.querySelectorAll('button')].find((button) => button.textContent.includes('অনুমোদন'));
publishAnswer.click();
await new Promise((resolve) => setTimeout(resolve, 0));
assert.match(window.document.querySelector('#questions-status').textContent, /উত্তর লিখুন/);
assert.equal(calls.some((call) => call.url.endsWith('/api/feedback/questions/moderate')), false, 'The UI refuses to publish an unanswered question');
answerField.value = 'প্রশ্নটির পূর্ণ উত্তর এখানে লিখলাম।';
publishAnswer.click();
await new Promise((resolve) => setTimeout(resolve, 10));
const questionModerationCall = calls.find((call) => call.url.endsWith('/api/feedback/questions/moderate'));
assert.equal(questionModerationCall.headers.get('X-Ead-Admin-Token'), encodedPassword, 'Answer publication remains authenticated');
assert.deepEqual(JSON.parse(questionModerationCall.options.body), {
  id: feedbackQuestion.id, status: 'approved', answer: 'প্রশ্নটির পূর্ণ উত্তর এখানে লিখলাম।',
});
assert.match(window.document.querySelector('#questions-status').textContent, /প্রকাশিত হয়েছে/);
assert.equal(window.document.querySelector('#question-pending-count').textContent, '০', 'Publishing an answer decrements the pending count');
assert.equal(window.document.querySelector('#overview-pending-questions').textContent, '০', 'The dashboard review queue updates after question moderation');
assert.equal(window.document.querySelector('#review-queue-total').textContent, '১টি অপেক্ষমাণ', 'Only the remaining reader submission stays in the review total');
window.document.querySelector('#question-filter').value = 'approved';
window.document.querySelector('#question-filter').dispatchEvent(new window.Event('change', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#questions-list .question-review-card').length, 1, 'Approved answers remain visible in the Admin status filter');
window.document.querySelector('#questions-select-all').click();
assert.equal(window.document.querySelector('#questions-bulk-reject').disabled, false, 'Questions can be bulk-rejected without offering bulk approval');
confirmChoice = true;
window.document.querySelector('#questions-bulk-reject').click();
await new Promise((resolve) => setTimeout(resolve, 10));
confirmChoice = false;
const bulkQuestionCall = calls.filter((call) => call.url.endsWith('/api/feedback/questions/moderate')).at(-1);
assert.deepEqual(JSON.parse(bulkQuestionCall.options.body), { id: feedbackQuestion.id, status: 'rejected', answer: 'প্রশ্নটির পূর্ণ উত্তর এখানে লিখলাম।' }, 'Question bulk action preserves any private answer but only rejects');
assert.equal(window.document.querySelector('#questions-bulk-reject').disabled, true, 'Already-rejected questions are not bulk-actionable again');

assert.equal(window.document.querySelector('#overview-submission-count').textContent, '১', 'The dashboard reports pending reader writing');
window.document.querySelector('[data-view="overview"]').click();
window.document.querySelector('[data-review-view="submissions"]').click();
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(window.document.querySelector('#submissions-view').hidden, false, 'Dashboard review shortcuts open reader-writing moderation');
assert.equal(window.document.querySelector('#submission-filter').value, 'pending', 'Dashboard review shortcuts select pending reader writing');
assert.equal(window.document.querySelectorAll('#submissions-list .submission-review-card').length, 1, 'Pending reader writing appears in Admin only');
assert.equal(window.document.querySelector('#submission-pending-count').textContent, '১', 'The sidebar shows pending reader-writing count');
let submissionCard = window.document.querySelector('.submission-review-card');
assert.match(submissionCard.querySelector('.feedback-private-meta').textContent, /reader\.private@example\.org/);
assert.match(submissionCard.querySelector('.feedback-privacy-note').textContent, /কখনো public API/);
assert.equal(submissionCard.querySelector('.feedback-message').textContent, feedbackSubmission.excerpt, 'Admin sees the submission excerpt as literal text');
assert.equal(submissionCard.querySelector('img'), null, 'Submitted text cannot inject Admin markup');
const submissionPreview = submissionCard.querySelector('.submission-preview');
submissionPreview.open = true;
assert.equal(submissionPreview.querySelector('.submission-body').textContent, feedbackSubmission.body, 'Admin can expand a complete text-only preview');
assert.equal(submissionCard.querySelector('.submission-sources').textContent, feedbackSubmission.sources, 'Admin can review submitted source notes');
const reviewerFeedback = 'প্রতিটি দাবির পাশে নির্দিষ্ট উৎস যোগ করুন।';
submissionCard.querySelector('.submission-reviewer-feedback').value = reviewerFeedback;
[...submissionCard.querySelectorAll('button')].find((button) => button.textContent.includes('মতামত সংরক্ষণ')).click();
await new Promise((resolve) => setTimeout(resolve, 10));
const feedbackSaveCall = calls.find((call) => {
  if (!call.url.endsWith('/api/feedback/submissions/moderate')) return false;
  const body = JSON.parse(call.options.body);
  return body.feedback === reviewerFeedback && !Object.hasOwn(body, 'status');
});
assert.equal(feedbackSaveCall.headers.get('X-Ead-Admin-Token'), encodedPassword, 'Saving writer feedback remains authenticated');
assert.deepEqual(JSON.parse(feedbackSaveCall.options.body), { id: feedbackSubmission.id, feedback: reviewerFeedback });
assert.match(window.document.querySelector('#submissions-status').textContent, /private নোট হিসেবে সংরক্ষিত/);
submissionCard = window.document.querySelector('.submission-review-card');
assert.equal(submissionCard.querySelector('.submission-reviewer-feedback').value, reviewerFeedback, 'Saved reviewer feedback persists in the Admin preview');
assert.equal(submissionCard.querySelector('.feedback-actions a[href^="mailto:"]').textContent, 'ইমেইলে মতামত পাঠান ↗', 'Admin can open a prefilled writer-feedback email when contact is an email address');
const submissionApprove = [...submissionCard.querySelectorAll('button')].find((button) => button.textContent.includes('অনুমোদন'));
submissionApprove.click();
await new Promise((resolve) => setTimeout(resolve, 10));
const submissionModerationCall = calls.find((call) => {
  if (!call.url.endsWith('/api/feedback/submissions/moderate')) return false;
  return JSON.parse(call.options.body).status === 'approved';
});
assert.equal(submissionModerationCall.headers.get('X-Ead-Admin-Token'), encodedPassword, 'Reader-writing approval remains authenticated');
assert.deepEqual(JSON.parse(submissionModerationCall.options.body), { id: feedbackSubmission.id, status: 'approved', feedback: reviewerFeedback });
assert.match(window.document.querySelector('#submissions-status').textContent, /লেখকের দেওয়া নামসহ public পাতায় প্রকাশিত/);
assert.equal(window.document.querySelector('#submission-pending-count').textContent, '০', 'Approving reader writing clears its pending badge');
assert.equal(window.document.querySelector('#overview-pending-submissions').textContent, '০', 'The dashboard review queue updates after submission moderation');
assert.equal(window.document.querySelector('#review-queue-total').textContent, 'কোনো অপেক্ষমাণ কাজ নেই', 'The review queue shows a clear all-reviewed state');
assert.equal(window.document.querySelector('#review-queue-status').dataset.tone, 'success');
window.document.querySelector('#submission-filter').value = 'approved';
window.document.querySelector('#submission-filter').dispatchEvent(new window.Event('change', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#submissions-list .submission-review-card').length, 1, 'Approved reader writing is retained in its status filter');
assert.equal(window.document.querySelector('.submission-review-card .submission-public-link').href, `https://ebrahim-ead.github.io/ead/own-writing.html?slug=${feedbackSubmission.slug}`, 'Admin can open the published reader-writing page');
window.document.querySelector('#submission-search').value = 'no-match';
window.document.querySelector('#submission-search').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#submissions-list .submission-review-card').length, 0, 'Reader-writing moderation supports searching');
window.document.querySelector('#submission-search').value = '';
window.document.querySelector('#submission-search').dispatchEvent(new window.Event('input', { bubbles: true }));
window.document.querySelector('#submissions-select-all').click();
assert.equal(window.document.querySelector('#submissions-bulk-reject').disabled, false, 'Visible reader submissions can be selected for safe bulk rejection');
confirmChoice = true;
window.document.querySelector('#submissions-bulk-reject').click();
await new Promise((resolve) => setTimeout(resolve, 10));
confirmChoice = false;
const bulkSubmissionCall = calls.filter((call) => call.url.endsWith('/api/feedback/submissions/moderate')).at(-1);
assert.equal(JSON.parse(bulkSubmissionCall.options.body).status, 'rejected', 'Bulk reader-writing moderation sends an explicit reject action');
assert.equal(JSON.parse(bulkSubmissionCall.options.body).id, feedbackSubmission.id);
feedbackSubmission.status = 'pending';
feedbackSubmission.publicationConsent = false;
window.document.querySelector('#submissions-refresh').click();
await new Promise((resolve) => setTimeout(resolve, 10));
window.document.querySelector('#submission-filter').value = 'all';
window.document.querySelector('#submission-filter').dispatchEvent(new window.Event('change', { bubbles: true }));
window.document.querySelector('#submissions-select-all').click();
assert.equal(window.document.querySelector('#submissions-bulk-approve').disabled, true, 'Bulk publishing is disabled when any selected reader lacks explicit publication consent');
assert.equal(calls.filter((call) => call.url.endsWith('/api/feedback/submissions/moderate') && JSON.parse(call.options.body).status === 'approved').length, 1, 'Consent failure sends no bulk publish request');

mobileNavToggle.click();
assert.equal(mobileNavToggle.getAttribute('aria-expanded'), 'true');
window.document.querySelector('[data-view="suggestions"]').click();
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(mobileNavToggle.getAttribute('aria-expanded'), 'false', 'Choosing a section closes the compact navigation');
assert.equal(window.document.querySelector('#suggestions-view').hidden, false, 'Admin can open the private suggestion inbox');
assert.equal(window.document.querySelector('#suggestion-filter').value, 'pending', 'The suggestion inbox opens on new submissions');
assert.equal(window.document.querySelectorAll('#suggestions-list .suggestion-review-card').length, 1, 'New private suggestions appear only in Admin');
let suggestionCard = window.document.querySelector('.suggestion-review-card');
assert.match(suggestionCard.querySelector('.feedback-private-meta').textContent, /private@example\.org/);
assert.match(suggestionCard.querySelector('.feedback-privacy-note').textContent, /public পাতা, সার্চ বা public API/);
assert.equal(suggestionCard.querySelector('.feedback-message').textContent, feedbackSuggestion.body, 'Admin sees the complete suggestion as literal text');
assert.equal(suggestionCard.querySelector('img'), null, 'Suggestion text cannot inject Admin markup');
window.document.querySelector('#suggestion-search').value = 'সার্চ খুলতে';
window.document.querySelector('#suggestion-search').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#suggestions-list .suggestion-review-card').length, 1, 'Suggestion search matches private message text');
window.document.querySelector('#suggestion-search').value = 'no-match';
window.document.querySelector('#suggestion-search').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#suggestions-list .suggestion-review-card').length, 0, 'Suggestion search narrows the visible inbox items');
window.document.querySelector('#suggestion-search').value = '';
window.document.querySelector('#suggestion-search').dispatchEvent(new window.Event('input', { bubbles: true }));
const dismissButton = suggestionCard.querySelector('.feedback-actions button');
const suggestionCallsBeforeDismiss = calls.filter((call) => call.url.endsWith('/api/feedback/suggestions/moderate')).length;
dismissButton.click();
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(calls.filter((call) => call.url.endsWith('/api/feedback/suggestions/moderate')).length, suggestionCallsBeforeDismiss, 'Cancelling the confirmation leaves the private suggestion pending');
confirmChoice = true;
dismissButton.click();
await new Promise((resolve) => setTimeout(resolve, 10));
confirmChoice = false;
const suggestionDismissCall = calls.find((call) => call.url.endsWith('/api/feedback/suggestions/moderate'));
assert.equal(suggestionDismissCall.headers.get('X-Ead-Admin-Token'), encodedPassword, 'Suggestion dismissal remains authenticated');
assert.deepEqual(JSON.parse(suggestionDismissCall.options.body), { id: feedbackSuggestion.id });
assert.match(confirmPrompts.at(-1), /বাতিল করে আর্কাইভ/);
assert.match(window.document.querySelector('#suggestions-status').textContent, /আর্কাইভ হয়েছে/);
assert.equal(window.document.querySelector('#suggestion-pending-count').textContent, '০', 'Archiving a suggestion clears the new-message badge');
assert.equal(window.document.querySelectorAll('#suggestions-list .suggestion-review-card').length, 0, 'Archived suggestions leave the default pending filter');
window.document.querySelector('#suggestion-filter').value = 'dismissed';
window.document.querySelector('#suggestion-filter').dispatchEvent(new window.Event('change', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#suggestions-list .suggestion-review-card').length, 1, 'Dismissed suggestions remain available in the archive filter');
assert.match(window.document.querySelector('.suggestion-review-card .record-badge').textContent, /বাতিল \/ আর্কাইভ/);
includeBulkSuggestion = true;
window.document.querySelector('#suggestions-refresh').click();
await new Promise((resolve) => setTimeout(resolve, 10));
window.document.querySelector('#suggestion-filter').value = 'pending';
window.document.querySelector('#suggestion-filter').dispatchEvent(new window.Event('change', { bubbles: true }));
window.document.querySelector('#suggestion-kind-filter').value = 'suggestion';
window.document.querySelector('#suggestion-kind-filter').dispatchEvent(new window.Event('change', { bubbles: true }));
window.document.querySelector('#suggestion-search').value = 'bulk moderation';
window.document.querySelector('#suggestion-search').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#suggestions-list .suggestion-review-card').length, 1, 'Suggestion kind, status and search filters compose together');
window.document.querySelector('#suggestions-select-all').click();
assert.equal(window.document.querySelector('#suggestions-bulk-dismiss').disabled, false, 'Pending private suggestions can be selected for non-destructive bulk archive');
confirmChoice = true;
window.document.querySelector('#suggestions-bulk-dismiss').click();
await new Promise((resolve) => setTimeout(resolve, 10));
confirmChoice = false;
const bulkSuggestionCall = calls.filter((call) => call.url.endsWith('/api/feedback/suggestions/moderate')).at(-1);
assert.deepEqual(JSON.parse(bulkSuggestionCall.options.body), { id: bulkSuggestion.id }, 'Bulk archive uses the existing protected dismiss API');
assert.match(window.document.querySelector('#suggestions-status').textContent, /১টি item-এ আর্কাইভ সম্পন্ন/);
assert.equal(window.document.querySelectorAll('#suggestions-list .suggestion-review-card').length, 0, 'Bulk-archived suggestions leave the pending filter');
window.document.querySelector('#suggestion-filter').value = 'dismissed';
window.document.querySelector('#suggestion-filter').dispatchEvent(new window.Event('change', { bubbles: true }));
window.document.querySelector('#suggestion-kind-filter').value = 'all';
window.document.querySelector('#suggestion-kind-filter').dispatchEvent(new window.Event('change', { bubbles: true }));
window.document.querySelector('#suggestion-search').value = '';
window.document.querySelector('#suggestion-search').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.equal(window.document.querySelectorAll('#suggestions-list .suggestion-review-card').length, 2, 'Bulk archive retains messages in the reviewable dismissed archive');

window.document.querySelector('[data-view="records"]').click();
assert.equal(window.document.querySelectorAll('.record-card').length, 2);
assert.equal(window.document.querySelector('.record-card h2').textContent, record.title);
assert.equal(window.document.querySelector('.record-card img'), null, 'stored title is rendered as text, not markup');
const publishedCard = window.document.querySelector('.record-card[data-record-slug="saved-editorial-note"]');
const draftCard = window.document.querySelector('.record-card[data-record-slug="admin-draft-to-delete"]');
assert.ok(publishedCard);
assert.ok(draftCard);
assert.ok(publishedCard.querySelector('.record-delete'), 'Published content exposes an explicit delete action');
assert.equal(publishedCard.querySelector('.record-delete').textContent, 'মুছুন');
assert.ok(draftCard.querySelector('.record-delete'), 'Unpublished content exposes the draft-delete action');
const recordFilter = window.document.querySelector('#record-filter');
recordFilter.value = 'draft';
recordFilter.dispatchEvent(new window.Event('change', { bubbles: true }));
assert.equal(window.document.querySelectorAll('.record-card').length, 1, 'The draft filter shows only unpublished records');
recordFilter.value = 'article';
recordFilter.dispatchEvent(new window.Event('change', { bubbles: true }));
assert.equal(window.document.querySelectorAll('.record-card').length, 2, 'The article filter shows all article records');
recordFilter.value = 'all';
recordFilter.dispatchEvent(new window.Event('change', { bubbles: true }));
const deleteButton = window.document.querySelector('.record-card[data-record-slug="admin-draft-to-delete"] .record-delete');
deleteButton.click();
await new Promise((resolve) => setTimeout(resolve, 0));
assert.match(confirmPrompts.at(-1), /খসড়াটি স্থায়ীভাবে মুছে ফেলবেন/);
assert.match(confirmPrompts.at(-1), /এই কাজ ফেরানো যাবে না/);
assert.equal(calls.some((call) => call.url.endsWith('/api/content/delete')), false, 'Canceling the confirmation leaves the draft untouched');
confirmChoice = true;
deleteButton.click();
await new Promise((resolve) => setTimeout(resolve, 10));
const deleteCall = calls.find((call) => call.url.endsWith('/api/content/delete'));
assert.ok(deleteCall, 'Confirming draft deletion calls the protected endpoint');
assert.equal(deleteCall.options.method, 'POST');
assert.equal(deleteCall.headers.get('X-Ead-Admin-Token'), encodedPassword, 'Draft deletion remains authenticated');
assert.deepEqual(JSON.parse(deleteCall.options.body), { slug: 'admin-draft-to-delete' });
assert.equal(window.document.querySelector('#record-count').textContent, '১', 'Deleting a draft updates the library count');
assert.equal(window.document.querySelector('#overview-draft-count').textContent, '০', 'Deleting a draft updates the dashboard count');
assert.equal(window.document.querySelector('#records-status').textContent, 'খসড়াটি স্থায়ীভাবে মুছে ফেলা হয়েছে।', 'Admin receives a deletion confirmation');
assert.equal(window.document.querySelectorAll('.record-card').length, 1, 'The deleted draft disappears from the library');
window.document.querySelector('.record-card .button-primary').click();
assert.equal(window.document.querySelector('#editor-view').hidden, false);
assert.equal(window.document.querySelector('#content-form [name="title"]').value, record.title);
assert.equal(window.document.querySelector('#preview-title').textContent, record.title);
window.document.querySelector('#full-preview-open').click();
const currentPreview = window.document.querySelector('#content-preview-dialog');
assert.equal(currentPreview.open, true, 'The full-preview action opens an accessible dialog');
assert.equal(currentPreview.querySelector('#full-preview-content h1').textContent, record.title, 'Full preview uses the reader-facing article title');
assert.equal(currentPreview.querySelector('#full-preview-content img'), null, 'Full preview renders untrusted titles as text');
assert.match(currentPreview.querySelector('#full-preview-content').textContent, /আগের ভূমিকা/);
window.document.querySelector('#content-preview-close').click();
assert.equal(currentPreview.open, false, 'The preview dialog has a working close control');
window.document.querySelector('#version-history-open').click();
await new Promise((resolve) => setTimeout(resolve, 10));
const historyDialog = window.document.querySelector('#version-history-dialog');
assert.equal(historyDialog.open, true, 'Saved-content history opens in a dialog');
assert.equal(window.document.querySelectorAll('#version-history-list .version-item').length, 1, 'The history list renders a prior saved version');
assert.match(window.document.querySelector('#version-history-list').textContent, /পূর্বে সংরক্ষিত শিরোনাম/);
window.document.querySelector('#version-history-list .version-item .button-outline').click();
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(currentPreview.open, true, 'An older saved version can be previewed without changing the editor');
assert.equal(currentPreview.querySelector('#full-preview-content h1').textContent, priorVersion.title);
assert.equal(currentPreview.querySelector('#full-preview-content img'), null, 'Historical preview also renders titles safely');
window.document.querySelector('#content-preview-close').click();
window.document.querySelector('#version-history-open').click();
await new Promise((resolve) => setTimeout(resolve, 10));
window.document.querySelector('#content-form [name="title"]').value = 'Rollback-এর আগে unsaved পরিবর্তন';
window.document.querySelector('#content-form [name="title"]').dispatchEvent(new window.Event('input', { bubbles: true }));
const restoreSetItem = window.Storage.prototype.setItem;
const submitCountBeforeUnsafeRestore = calls.filter((call) => call.url.endsWith('/api/content/submit')).length;
window.Storage.prototype.setItem = function failRestoreAutosave() { throw new Error('storage unavailable'); };
confirmChoice = true;
window.document.querySelector('#version-history-list .version-item .button-danger').click();
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(calls.filter((call) => call.url.endsWith('/api/content/submit')).length, submitCountBeforeUnsafeRestore, 'Rollback is canceled before writing D1 if dirty editor changes cannot be protected locally');
assert.equal(window.document.querySelector('#content-form [name="title"]').value, 'Rollback-এর আগে unsaved পরিবর্তন', 'A blocked rollback leaves unsaved editor content intact');
assert.match(window.document.querySelector('#version-history-status').textContent, /বর্তমান পরিবর্তন রাখা যায়নি/);
window.Storage.prototype.setItem = restoreSetItem;
confirmChoice = true;
window.document.querySelector('#version-history-list .version-item .button-danger').click();
await new Promise((resolve) => setTimeout(resolve, 15));
confirmChoice = false;
const restoreCall = calls.filter((call) => call.url.endsWith('/api/content/submit')).at(-1);
const restoreBody = JSON.parse(restoreCall.options.body);
assert.equal(restoreBody.status, 'draft', 'Rollback restores the historical draft/publication state');
assert.equal(restoreBody.originalSlug, record.slug, 'Rollback updates the current D1 record instead of creating an unrelated record');
assert.equal(restoreBody.originalUpdatedAt, record.updatedAt, 'Rollback uses the current saved timestamp for stale-write protection');
assert.equal(restoreBody.article.title, priorVersion.title, 'Rollback submits the historical article snapshot to the normal content API');
assert.equal(window.document.querySelector('#content-form [name="title"]').value, priorVersion.title, 'The editor shows the restored content');
assert.equal(window.localStorage.length, 0, 'Successful rollback does not leave a password or obsolete editor autosave in browser storage');
assert.match(window.document.querySelector('#form-message').textContent, /খসড়া সংরক্ষিত/);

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

const submitCall = calls.filter((call) => call.url === 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/content/submit').at(-1);
assert.ok(submitCall, 'the editor posts to the Cloudflare API');
assert.equal(submitCall.options.method, 'POST');
const submitBody = JSON.parse(submitCall.options.body);
assert.equal(submitBody.article.slug, 'ui-smoke-test');
assert.equal(submitBody.status, 'published');
assert.equal(submitBody.originalSlug, 'saved-editorial-note', 'Editing and renaming an existing record preserves its original D1 slug for the update');
assert.equal(submitBody.article.sections.length, 2);
assert.equal(submitBody.article.references.length, 1);
assert.equal(submitCall.headers.get('X-Ead-Admin-Token'), encodedPassword);
assert.match(window.document.querySelector('#form-message').textContent, /প্রকাশিত পাতা খুলুন/);
assert.equal(window.document.querySelector('#submit-button').disabled, false);

window.document.querySelector('#save-draft-button').click();
await new Promise((resolve) => setTimeout(resolve, 10));
const draftCall = calls.filter((call) => call.url.endsWith('/api/content/submit')).at(-1);
const draftBody = JSON.parse(draftCall.options.body);
assert.equal(draftBody.status, 'draft', 'The editor offers a direct private-draft save');
assert.equal(draftBody.article.slug, 'ui-smoke-test');
assert.equal(draftBody.originalSlug, 'ui-smoke-test', 'Editing the saved record keeps the renamed slug as its update key');
assert.match(window.document.querySelector('#form-message').textContent, /খসড়া সংরক্ষিত হয়েছে/);
assert.equal(window.document.querySelector('#form-message a'), null, 'Saving a draft does not expose a public reader link');

window.document.querySelector('[data-view="records"]').click();
const publishedDeleteButton = window.document.querySelector('.record-card[data-record-slug="saved-editorial-note"] .record-delete');
assert.ok(publishedDeleteButton, 'The library keeps a delete action available after content is published');
confirmChoice = true;
publishedDeleteButton.click();
await new Promise((resolve) => setTimeout(resolve, 10));
confirmChoice = false;
assert.match(confirmPrompts.at(-1), /প্রকাশিত কনটেন্টটি স্থায়ীভাবে মুছে ফেলবেন/);
assert.match(confirmPrompts.at(-1), /প্রকাশিত তালিকা ও পাঠকের পাতায় আর দেখা যাবে না/);
assert.match(confirmPrompts.at(-1), /এই কাজ ফেরানো যাবে না/);
const publishedDeleteCall = calls.filter((call) => call.url.endsWith('/api/content/delete')).at(-1);
assert.deepEqual(JSON.parse(publishedDeleteCall.options.body), { slug: 'saved-editorial-note' });
assert.equal(libraryRecords.length, 0, 'Confirming published-content deletion removes the record from the API fixture');
assert.equal(window.document.querySelector('#record-count').textContent, '০', 'Deleting published content updates the Admin library count');
assert.equal(window.document.querySelector('#records-status').textContent, 'প্রকাশিত কনটেন্টটি সাইট থেকে সরিয়ে স্থায়ীভাবে মুছে ফেলা হয়েছে।', 'Admin confirms that published content is no longer public');
assert.equal(window.document.querySelectorAll('.record-card').length, 0, 'The deleted published article disappears from the library');

window.document.querySelector('#logout-button').click();
assert.equal(window.document.querySelector('#admin-app').hidden, true);
assert.equal(window.document.querySelector('#login-screen').hidden, false);
assert.equal(window.document.querySelectorAll('#overview-records .overview-record').length, 0, 'Logout clears private record details from the in-memory dashboard');
assert.equal(window.document.querySelectorAll('#overview-drafts .overview-draft-item').length, 0, 'Logout clears private drafts from the in-memory dashboard');
assert.equal(window.document.querySelectorAll('#submissions-list .submission-review-card').length, 0, 'Logout clears private reader-submission details from memory');
assert.equal(window.document.querySelectorAll('#suggestions-list .suggestion-review-card').length, 0, 'Logout clears private site suggestions from memory');
assert.equal(window.document.querySelectorAll('#activity-list .activity-item').length, 0, 'Logout clears private activity events from memory');
assert.equal(window.document.querySelectorAll('#security-list .activity-item').length, 0, 'Logout clears private security events');
assert.equal(window.document.querySelector('#submission-pending-count').textContent, '০', 'Logout clears the private submission badge');
assert.equal(window.document.querySelector('#suggestion-pending-count').textContent, '০', 'Logout clears the private suggestion badge');
loginInput.value = 'wrong-after-logout';
loginForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(calls.at(-1).headers.get('X-Ead-Admin-Token'), encodeURIComponent('wrong-after-logout'), 'Logout forgets the prior password and requires a fresh login');

const regularFetch = window.fetch;
const delayedFeedbackResponses = [];
const delayedFeedbackPayloads = {
  '/api/feedback/comments': { comments: [feedbackComment] },
  '/api/feedback/questions': { questions: [feedbackQuestion] },
  '/api/feedback/submissions': { submissions: [feedbackSubmission] },
};
window.fetch = (url, options = {}) => {
  const path = new URL(url, window.location.href).pathname;
  if (!Object.hasOwn(delayedFeedbackPayloads, path)) return regularFetch(url, options);
  return new Promise((resolve) => delayedFeedbackResponses.push(() => resolve({
    ok: true,
    status: 200,
    headers: { get: (name) => name.toLowerCase() === 'content-type' ? 'application/json' : null },
    json: async () => delayedFeedbackPayloads[path],
  })));
};
loginInput.value = adminPassword;
loginForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(window.document.querySelector('#admin-app').hidden, false, 'A fresh login opens before slow inbox requests finish');
assert.equal(delayedFeedbackResponses.length, 3, 'The slow-login test holds all three private inbox responses');
window.document.querySelector('#logout-button').click();
assert.equal(window.document.querySelector('#login-submit').disabled, false, 'Logout keeps the next login available during an in-flight request');
assert.equal(window.document.querySelector('#overview-pending-comments').textContent, '—', 'Logout clears the in-flight review counts');
delayedFeedbackResponses.forEach((release) => release());
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(window.document.querySelectorAll('#comments-list .comment-review-card').length, 0, 'A late response cannot repopulate private comments after logout');
assert.equal(window.document.querySelectorAll('#questions-list .question-review-card').length, 0, 'A late response cannot repopulate private questions after logout');
assert.equal(window.document.querySelectorAll('#submissions-list .submission-review-card').length, 0, 'A late response cannot repopulate private submissions after logout');
assert.equal(window.document.querySelector('#review-queue-status').textContent, 'লগইন করলে পাঠক-প্রতিক্রিয়ার সারি দেখা যাবে।', 'A stale request cannot overwrite the logged-out dashboard state');

const workerHtml = readFileSync(new URL('../cloudflare-admin/public/admin/index.html', import.meta.url), 'utf8');
assert.match(workerHtml, /প্রবন্ধ সংকলনের নিয়মিত তালিকায় যুক্ত হবে/, 'The Worker-hosted Admin uses the same article-collection copy');
assert.match(workerHtml, /admin\.css\?v=17/, 'Worker-hosted Admin busts the changed activity-log stylesheet cache');
assert.match(workerHtml, /login\.css\?v=3/, 'Worker-hosted Admin uses the current login styles');
assert.match(workerHtml, /admin\.js\?v=22/, 'Worker-hosted Admin busts the changed activity-log script cache');
assert.match(workerHtml, /data-view="suggestions"/, 'Worker-hosted Admin includes the private suggestion inbox');
assert.match(workerHtml, /data-view="activity"/, 'Worker-hosted Admin includes the activity-log navigation');
assert.match(workerHtml, /id="activity-view"/, 'Worker-hosted Admin includes the protected activity-log panel');
assert.match(workerHtml, /id="overview-pending-comments"/, 'Worker-hosted Admin includes the live moderation queue');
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

const d1ErrorDom = new JSDOM(html, { url: 'https://ebrahim-ead.github.io/ead/admin.html', runScripts: 'outside-only' });
const d1ErrorWindow = d1ErrorDom.window;
d1ErrorWindow.matchMedia = () => ({ matches: true });
d1ErrorWindow.scrollTo = () => {};
const d1ErrorCalls = [];
d1ErrorWindow.fetch = async (url, options = {}) => {
  d1ErrorCalls.push({ url: String(url), options });
  const pathname = new URL(url, d1ErrorWindow.location.href).pathname;
  if (pathname === '/api/auth') {
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ email: 'অ্যাডমিন' }) };
  }
  if (pathname === '/api/content/records' || pathname === '/api/content/health' || pathname === '/api/content/submit') {
    return {
      ok: false,
      status: 503,
      headers: { get: () => 'application/json' },
      json: async () => ({ error: 'Cloudflare Worker-এ CONTENT_DB D1 binding সেট করা নেই। EAD-এর D1 database bind করে migration চালান।' }),
    };
  }
  assert.fail(`Unexpected D1-error API URL: ${url}`);
};
d1ErrorWindow.eval(script);
d1ErrorWindow.document.querySelector('#login-password').value = adminPassword;
d1ErrorWindow.document.querySelector('#login-form').dispatchEvent(new d1ErrorWindow.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 10));
assert.equal(d1ErrorWindow.document.querySelector('#overview-view').hidden, false, 'A missing D1 binding does not lock the admin out');
assert.equal(d1ErrorWindow.document.querySelector('#connection-card').dataset.state, 'error');
assert.match(d1ErrorWindow.document.querySelector('#connection-title').textContent, /D1 সংযোগে সমস্যা/);
assert.match(d1ErrorWindow.document.querySelector('#connection-detail').textContent, /CONTENT_DB D1 binding/);
assert.equal(d1ErrorWindow.document.querySelector('[data-view="records"]').disabled, false, 'A D1 binding error leaves admin navigation usable');
assert.equal(d1ErrorWindow.document.querySelector('#submit-button').disabled, false, 'A D1 error does not permanently disable the editor');
d1ErrorWindow.document.querySelector('#overview-new-content').click();
const d1ErrorForm = d1ErrorWindow.document.querySelector('#content-form');
d1ErrorForm.elements.namedItem('title').value = 'D1 সংযোগ পরীক্ষা';
d1ErrorForm.elements.namedItem('slug').value = 'd1-connection-check';
d1ErrorForm.elements.namedItem('excerpt').value = 'D1 binding error test';
d1ErrorForm.elements.namedItem('introduction').value = 'Test introduction';
d1ErrorWindow.document.querySelector('.section-card [data-field="heading"]').value = 'Test section';
d1ErrorWindow.document.querySelector('.section-card [data-field="body"]').value = 'Test body';
d1ErrorForm.dispatchEvent(new d1ErrorWindow.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 10));
const d1SubmitBody = JSON.parse(d1ErrorCalls.find((call) => call.url.endsWith('/api/content/submit')).options.body);
assert.equal(d1SubmitBody.originalSlug, null, 'A new editor entry is distinguished from an update so existing slugs cannot be overwritten');
assert.match(d1ErrorWindow.document.querySelector('#form-message').textContent, /CONTENT_DB D1 binding/);
assert.equal(d1ErrorWindow.document.querySelector('#connection-card').dataset.state, 'error', 'A submit-time D1 error is reflected in dashboard health');

async function adminWithHealth(health) {
  const healthDom = new JSDOM(html, { url: 'https://ebrahim-ead.github.io/ead/admin.html', runScripts: 'outside-only' });
  const healthWindow = healthDom.window;
  healthWindow.matchMedia = () => ({ matches: true });
  healthWindow.scrollTo = () => {};
  healthWindow.fetch = async (url) => {
    const pathname = new URL(url, healthWindow.location.href).pathname;
    const result = pathname === '/api/auth' ? { email: 'অ্যাডমিন' }
      : pathname === '/api/content/records' ? { records: [] }
        : pathname === '/api/content/health' ? health
          : pathname === '/api/feedback/comments' ? { comments: [] }
            : pathname === '/api/feedback/questions' ? { questions: [] }
              : pathname === '/api/feedback/submissions' ? { submissions: [] }
                : pathname === '/api/feedback/suggestions' ? { suggestions: [] }
                  : { events: [] };
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => result };
  };
  healthWindow.eval(script);
  healthWindow.document.querySelector('#login-password').value = adminPassword;
  healthWindow.document.querySelector('#login-form').dispatchEvent(new healthWindow.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve, 15));
  return healthWindow;
}
const mismatchHealthWindow = await adminWithHealth({
  status: 'database_config_mismatch', schemaVersion: '0006', expectedTableCount: 8, presentTableCount: 8,
  missingTables: [], missingTriggers: [], database: {
    expectedName: 'eadd1', expectedId: 'expected-id', configuredName: 'other-db', configuredId: 'wrong-id',
  },
});
assert.equal(mismatchHealthWindow.document.querySelector('#connection-card').dataset.state, 'warning', 'An expected/configured D1 identity mismatch is a visible health warning');
assert.match(mismatchHealthWindow.document.querySelector('#connection-title').textContent, /D1 database config মেলেনি/);
assert.match(mismatchHealthWindow.document.querySelector('#connection-detail').textContent, /Dashboard/);
const migrationHealthWindow = await adminWithHealth({
  status: 'needs_migration', schemaVersion: '0006', expectedTableCount: 8, presentTableCount: 6,
  missingTables: ['admin_content_slug_aliases', 'admin_activity_log'], missingTriggers: ['admin_activity_log_retain_latest_1000'],
});
assert.equal(migrationHealthWindow.document.querySelector('#connection-card').dataset.state, 'warning', 'An incomplete D1 migration is visible without locking the Admin');
assert.match(migrationHealthWindow.document.querySelector('#connection-detail').textContent, /admin_content_slug_aliases/);
assert.match(migrationHealthWindow.document.querySelector('#connection-detail').textContent, /verified backup ও checksum/);

const recoveryDom = new JSDOM(html, { url: 'https://ebrahim-ead.github.io/ead/admin.html', runScripts: 'outside-only' });
const recoveryWindow = recoveryDom.window;
recoveryWindow.matchMedia = () => ({ matches: true });
recoveryWindow.scrollTo = () => {};
let recoveryConfirm = true;
const recoveryPrompts = [];
recoveryWindow.confirm = (message) => { recoveryPrompts.push(message); return recoveryConfirm; };
const recoveredArticle = { ...record, title: 'Browser autosave থেকে পুনরুদ্ধার' };
const validAutosave = {
  version: 1,
  editedAt: '2026-10-31T00:00:00.000Z',
  editingSlug: record.slug,
  editingBaseUpdatedAt: record.updatedAt,
  editingStatus: record.status,
  article: recoveredArticle,
};
recoveryWindow.localStorage.setItem('ead.admin.editor.autosave.v1', JSON.stringify({
  ...validAutosave,
  article: { ...recoveredArticle, sections: [null] },
}));
recoveryWindow.fetch = async (url) => {
  const pathname = new URL(url, recoveryWindow.location.href).pathname;
  const result = pathname === '/api/auth' ? { email: 'অ্যাডমিন' }
    : pathname === '/api/content/records' ? { records: [{ ...record, article: { ...record } }] }
      : pathname === '/api/content/health' ? { status: 'ready', schemaVersion: '0006', expectedTableCount: 8, presentTableCount: 8, missingTables: [], missingTriggers: [], backup: { status: 'not_monitored' } }
        : pathname === '/api/feedback/comments' ? { comments: [] }
          : pathname === '/api/feedback/questions' ? { questions: [] }
            : pathname === '/api/feedback/submissions' ? { submissions: [] }
              : pathname === '/api/feedback/suggestions' ? { suggestions: [] }
                : { ok: true };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => result };
};
recoveryWindow.eval(script);
recoveryWindow.document.querySelector('#login-password').value = adminPassword;
recoveryWindow.document.querySelector('#login-form').dispatchEvent(new recoveryWindow.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 15));
assert.equal(recoveryWindow.document.querySelector('#editor-view').hidden, true, 'Malformed local autosaves are ignored instead of crashing login or populating the editor');
assert.equal(recoveryWindow.localStorage.getItem('ead.admin.editor.autosave.v1') !== null, true, 'Ignoring malformed autosave data does not silently erase the local copy');
recoveryWindow.localStorage.setItem('ead.admin.editor.autosave.v1', JSON.stringify(validAutosave));
recoveryWindow.document.querySelector('#logout-button').click();
recoveryWindow.document.querySelector('#login-password').value = adminPassword;
recoveryWindow.document.querySelector('#login-form').dispatchEvent(new recoveryWindow.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 15));
assert.equal(recoveryWindow.document.querySelector('#editor-view').hidden, false, 'Login offers and restores a browser-local saved draft');
assert.equal(recoveryWindow.document.querySelector('#content-form [name="title"]').value, recoveredArticle.title, 'Recovery restores the unsaved form values');
assert.match(recoveryWindow.document.querySelector('#autosave-status').textContent, /Browser autosave পুনরুদ্ধার/);
recoveryWindow.document.querySelector('#content-form [name="title"]').value = 'আরও নতুন browser autosave';
recoveryWindow.document.querySelector('#content-form [name="title"]').dispatchEvent(new recoveryWindow.Event('input', { bubbles: true }));
const storageSetItem = recoveryWindow.Storage.prototype.setItem;
recoveryWindow.Storage.prototype.setItem = function failStorageWrite() { throw new Error('storage unavailable'); };
recoveryWindow.document.querySelector('[data-view="records"]').click();
assert.equal(recoveryWindow.document.querySelector('#editor-view').hidden, false, 'Navigation is blocked if the promised browser autosave cannot be written');
assert.match(recoveryWindow.document.querySelector('#form-message').textContent, /Browser storage-এ অটো-সেভ হয়নি/);
assert.equal(JSON.parse(recoveryWindow.localStorage.getItem('ead.admin.editor.autosave.v1')).article.title, recoveredArticle.title, 'A failed autosave does not overwrite the earlier recoverable local copy');
recoveryWindow.Storage.prototype.setItem = storageSetItem;
recoveryWindow.document.querySelector('#content-form [name="title"]').dispatchEvent(new recoveryWindow.Event('input', { bubbles: true }));
await new Promise((resolve) => setTimeout(resolve, 500));
let savedAutosave = JSON.parse(recoveryWindow.localStorage.getItem('ead.admin.editor.autosave.v1'));
assert.equal(savedAutosave.article.title, 'আরও নতুন browser autosave', 'Editor changes autosave locally after a short debounce');
assert.equal(JSON.stringify(savedAutosave).includes(adminPassword), false, 'Autosave never persists the admin password');
assert.equal(recoveryWindow.localStorage.getItem('ead.admin.editor.autosave.v1').includes(encodeURIComponent(adminPassword)), false, 'Autosave does not persist an encoded password either');
const unload = new recoveryWindow.Event('beforeunload', { cancelable: true });
recoveryWindow.dispatchEvent(unload);
assert.equal(unload.defaultPrevented, true, 'A dirty editor warns before the browser unloads');
assert.equal(recoveryWindow.localStorage.getItem('ead.admin.editor.autosave.v1') !== null, true, 'The unload warning synchronously flushes the browser autosave');
recoveryConfirm = false;
recoveryWindow.document.querySelector('[data-view="records"]').click();
assert.equal(recoveryWindow.document.querySelector('#editor-view').hidden, false, 'Canceling the unsaved-change warning keeps the editor open');
recoveryConfirm = true;
recoveryWindow.document.querySelector('[data-view="records"]').click();
assert.equal(recoveryWindow.document.querySelector('#records-view').hidden, false, 'Accepting the warning safely leaves the editor after saving locally');
recoveryConfirm = false;
recoveryWindow.document.querySelector('#logout-button').click();
assert.equal(recoveryWindow.document.querySelector('#admin-app').hidden, false, 'Canceling logout keeps the dirty editor and authenticated session open');
recoveryConfirm = true;
recoveryWindow.document.querySelector('#logout-button').click();
assert.equal(recoveryWindow.document.querySelector('#login-screen').hidden, false, 'Confirmed logout still clears the authenticated session');
assert.equal(recoveryWindow.localStorage.getItem('ead.admin.editor.autosave.v1') !== null, true, 'Logout retains the recoverable editor copy without storing credentials');
recoveryWindow.document.querySelector('#login-password').value = adminPassword;
recoveryWindow.document.querySelector('#login-form').dispatchEvent(new recoveryWindow.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((resolve) => setTimeout(resolve, 15));
assert.equal(recoveryWindow.document.querySelector('#content-form [name="title"]').value, 'আরও নতুন browser autosave', 'The latest browser autosave recovers after logout and a fresh login');
assert.equal(JSON.stringify(JSON.parse(recoveryWindow.localStorage.getItem('ead.admin.editor.autosave.v1'))).includes(adminPassword), false, 'A recovered draft still contains no admin password');

const adminCss = readFileSync(new URL('../cloudflare-admin/public/admin/admin.css', import.meta.url), 'utf8');
for (const weight of ['400', '600', '700', '800']) {
  const fontFile = `../cloudflare-admin/public/admin/fonts/noto-sans-bengali-${weight}.woff2`;
  assert.ok(adminCss.includes(`fonts/noto-sans-bengali-${weight}.woff2`), `Admin styles register the local Bengali ${weight} font`);
  assert.ok(readFileSync(new URL(fontFile, import.meta.url)).byteLength > 10_000, `The Bengali ${weight} font asset is present`);
}
assert.match(html, /admin\.css\?v=17/, 'Responsive Admin styles bust the cache after adding the activity-log UI');
assert.match(html, /login\.css\?v=3/, 'The login stylesheet uses a cache-busted, valid root asset path');
assert.match(html, /admin\.js\?v=22/, 'Activity-log interactions use a fresh admin-script cache version');
console.log('Admin UI smoke checks passed.');
