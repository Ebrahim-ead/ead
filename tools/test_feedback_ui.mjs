#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const feedbackScript = readFileSync(new URL('../assets/article-feedback.js', import.meta.url), 'utf8');
const readerScript = readFileSync(new URL('../assets/own-writing.js', import.meta.url), 'utf8');
const answersScript = readFileSync(new URL('../assets/answers.js', import.meta.url), 'utf8');
const askHtml = readFileSync(new URL('../ask.html', import.meta.url), 'utf8');
const askDocument = new JSDOM(askHtml).window.document;
const askBehavior = [...askDocument.scripts].find((script) => script.textContent.includes('var FS_FORM'))?.textContent;
assert.ok(askBehavior, 'The ask page still contains its FormSubmit delivery script');
assert.ok(askHtml.includes('প্রশ্নের লেখা উত্তরসহ Admin অনুমোদন করলে'), 'The ask page explains that public Q&A requires Admin approval');
assert.ok(askHtml.includes('আপনার নাম, যোগাযোগ ও ধর্মীয় পরিচয় সেখানে দেখানো হবে না'), 'The ask page explains which question details stay private');
assert.ok(!askHtml.includes('সাইটে প্রকাশ করা হয় না'), 'The former no-publication claim no longer contradicts the answers feature');
const siteOrigin = 'https://ebrahim-ead.github.io';
const worker = 'https://ead-content-admin.www-mdrazu55555.workers.dev';
const staticArticleSlugs = [
  'universe-infinite', 'ithna-ashari-shia-aqeedah', 'abu-tahir-al-jannabi', 'bible-alcohol',
  'jesus-bible-quran', 'bible-science-analysis', 'muslim-inventions', 'islam-spread-history',
  'quran-compilation-history', 'four-pillars-logic', 'logic', 'quran-science',
  'contingency-argument', 'filistin-tarihi', 'filistin-dharma-gurutto', 'makkah-1979',
];
let checks = 0;
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}
function ok(value, message) {
  assert.ok(value, message);
  checks++;
}
function response(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 15));

// A static article mounts the name/comment form, fetches only approved comments and renders untrusted text safely.
for (const slug of staticArticleSlugs) {
  const html = readFileSync(new URL(`../${slug}.html`, import.meta.url), 'utf8');
  ok(html.includes(`data-article-feedback data-article-slug="${slug}"`), `${slug}.html contains its own comment mount`);
  ok(html.includes('assets/article-feedback.js?v=1'), `${slug}.html loads the comment client`);
}
const staticHtml = readFileSync(new URL('../bible-alcohol.html', import.meta.url), 'utf8');
const staticDom = new JSDOM(staticHtml, { url: `${siteOrigin}/ead/bible-alcohol.html`, runScripts: 'outside-only' });
const staticWindow = staticDom.window;
const staticCalls = [];
const approvedComment = {
  id: 'comment-1234567890', slug: 'bible-alcohol', name: '<img src=x onerror=alert(1)>',
  body: 'নিরাপদ টেক্সট <script>alert(1)</script>', createdAt: '2026-10-30T12:00:00.000Z',
};
staticWindow.fetch = async (url, options = {}) => {
  staticCalls.push({ url: String(url), options });
  if (options.method === 'POST') return response({ ok: true, message: 'অনুমোদনের অপেক্ষায়।' }, 201);
  return response({ comments: [approvedComment] });
};
staticWindow.eval(feedbackScript);
await tick();
const staticSection = staticWindow.document.querySelector('[data-article-feedback][data-article-slug="bible-alcohol"]');
ok(Boolean(staticSection), 'Static article HTML contains its comment section');
equal(staticSection.hidden, false, 'Published static articles show the moderation form');
equal(staticSection.querySelector('[data-comment-name]').required, true, 'The comment form requires a name');
equal(staticSection.querySelector('[data-comment-body]').required, true, 'The comment form requires comment text');
equal(staticCalls[0].url, `${worker}/api/public/comments?slug=bible-alcohol`, 'Static articles read comments using their article slug');
equal(staticSection.querySelector('.article-comment').textContent.includes('<img'), true, 'Comment markup is rendered as visible text rather than executable HTML');
equal(staticSection.querySelector('.article-comment img'), null, 'A comment cannot inject an image element');
equal(staticSection.querySelector('.article-comment script'), null, 'A comment cannot inject a script element');
staticSection.querySelector('[data-comment-name]').value = 'পাঠক';
staticSection.querySelector('[data-comment-body]').value = 'প্রাসঙ্গিক মন্তব্য';
staticSection.querySelector('[data-comment-form]').dispatchEvent(new staticWindow.Event('submit', { bubbles: true, cancelable: true }));
await tick();
const staticPost = staticCalls.find((call) => call.options.method === 'POST');
equal(staticPost.url, `${worker}/api/public/comments`, 'Static article comments post to the public Worker endpoint');
equal(staticPost.options.credentials, 'omit', 'Comment submission sends no cookies or Admin credentials');
const postedComment = JSON.parse(staticPost.options.body);
equal(postedComment.slug, 'bible-alcohol', 'Comment payload is bound to the current article slug');
equal(postedComment.name, 'পাঠক', 'Comment payload includes the required public display name');
equal(postedComment.body, 'প্রাসঙ্গিক মন্তব্য', 'Comment payload includes the comment body');
equal(staticSection.querySelector('[data-comment-submit-status]').textContent, 'অনুমোদনের অপেক্ষায়।', 'The reader sees the moderation confirmation');
equal(staticSection.querySelectorAll('.article-comment').length, 1, 'A pending comment is not added directly to public comments');

// A scheduled article stays without visible comments until the release script marks it published.
const scheduledHtml = readFileSync(new URL('../universe-infinite.html', import.meta.url), 'utf8');
const scheduledDom = new JSDOM(scheduledHtml, { url: `${siteOrigin}/ead/universe-infinite.html`, runScripts: 'outside-only' });
const scheduledWindow = scheduledDom.window;
let scheduledFetches = 0;
scheduledWindow.fetch = async () => { scheduledFetches++; return response({ comments: [] }); };
scheduledWindow.eval(feedbackScript);
await tick();
equal(scheduledWindow.document.querySelector('[data-article-feedback]').hidden, true, 'Scheduled static articles hide comment controls before release');
equal(scheduledFetches, 0, 'A locked article does not fetch public comments');

// A D1-published dynamic article gets its own comments panel; general information pages do not.
const dynamicArticle = {
  kind: 'article', slug: 'dynamic-reader-article', title: 'D1-এ প্রকাশিত লেখা', category: 'দর্শন',
  subtitle: '', excerpt: 'নমুনা লেখা।', introduction: 'প্রথম অনুচ্ছেদ।',
  sections: [{ heading: 'আলোচনা', body: 'মূল বক্তব্য।' }], conclusion: '', references: [],
};
const dynamicRecord = {
  slug: dynamicArticle.slug, kind: 'article', title: dynamicArticle.title, category: dynamicArticle.category,
  subtitle: '', excerpt: dynamicArticle.excerpt, status: 'published', article: dynamicArticle,
  updatedAt: '2026-10-31T00:00:00.000Z', publishedAt: '2026-10-30T00:00:00.000Z',
};
const dynamicDom = new JSDOM(readFileSync(new URL('../own-writing.html', import.meta.url), 'utf8'), {
  url: `${siteOrigin}/ead/own-writing.html?slug=${dynamicArticle.slug}`, runScripts: 'outside-only',
});
const dynamicWindow = dynamicDom.window;
const dynamicCalls = [];
dynamicWindow.fetch = async (url, options = {}) => {
  dynamicCalls.push({ url: String(url), options });
  if (String(url).startsWith(`${worker}/api/public/content`)) return response({ record: dynamicRecord });
  if (String(url).startsWith(`${worker}/api/public/comments`)) return response({ comments: [] });
  assert.fail(`Unexpected dynamic reader request ${url}`);
};
dynamicWindow.eval(feedbackScript);
dynamicWindow.eval(readerScript);
await tick();
const dynamicSection = dynamicWindow.document.querySelector('#own-writing-article [data-article-feedback]');
ok(Boolean(dynamicSection), 'A published dynamic article receives the same comments section');
equal(dynamicSection.dataset.articleSlug, dynamicArticle.slug, 'The dynamic comments panel uses the published slug');
equal(dynamicWindow.document.querySelector('#own-writing-article').dataset.contentKind, 'article', 'The reader marks its dynamic article kind for the feedback script');
const dynamicPage = { ...dynamicRecord, kind: 'page', slug: 'dynamic-reader-page', article: { ...dynamicArticle, kind: 'page', slug: 'dynamic-reader-page' } };
const pageDom = new JSDOM(readFileSync(new URL('../own-writing.html', import.meta.url), 'utf8'), {
  url: `${siteOrigin}/ead/own-writing.html?slug=${dynamicPage.slug}`, runScripts: 'outside-only',
});
const pageWindow = pageDom.window;
pageWindow.fetch = async () => response({ record: dynamicPage });
pageWindow.eval(feedbackScript);
pageWindow.eval(readerScript);
await tick();
equal(pageWindow.document.querySelector('#own-writing-article [data-article-feedback]'), null, 'Published non-article pages do not receive article comment forms');

// Public answers include only approved question/answer text; private Admin metadata is never rendered.
const answersHtml = readFileSync(new URL('../answers.html', import.meta.url), 'utf8');
const answersDom = new JSDOM(answersHtml, { url: `${siteOrigin}/ead/answers.html`, runScripts: 'outside-only' });
const answersWindow = answersDom.window;
let answersRequest;
answersWindow.fetch = async (url, options = {}) => {
  answersRequest = { url: String(url), options };
  return response({ answers: [{
    id: 'answer-1234567890', topic: 'দর্শন', question: 'প্রশ্ন <img src=x onerror=alert(1)>',
    answer: 'উত্তর <script>alert(2)</script>', publishedAt: '2026-10-31T00:00:00.000Z',
    name: 'Private name', contact: 'private@example.org', religiousIdentity: 'private identity',
  }] });
};
answersWindow.eval(answersScript);
await tick();
equal(answersRequest.url, `${worker}/api/public/answers`, 'The answers page uses its anonymous public API');
equal(answersRequest.options.credentials, 'omit', 'The answers page sends no Admin credentials');
equal(answersWindow.document.querySelectorAll('.answer-card').length, 1, 'Approved Q&A is shown as a public card');
equal(answersWindow.document.querySelector('.answer-card').textContent.includes('private@example.org'), false, 'The public Q&A page does not expose a submitter email');
equal(answersWindow.document.querySelector('.answer-card').textContent.includes('Private name'), false, 'The public Q&A page does not expose submitter names');
equal(answersWindow.document.querySelector('.answer-card img'), null, 'Question text cannot inject HTML into the answers page');
equal(answersWindow.document.querySelector('.answer-card script'), null, 'Answer text cannot inject executable markup');

// The existing FormSubmit email is still attempted alongside the Admin inbox write.
const askDom = new JSDOM(askHtml, { url: `${siteOrigin}/ead/ask.html`, runScripts: 'outside-only' });
const askWindow = askDom.window;
equal(askWindow.document.getElementById('an').maxLength, 80, 'The ask form enforces the Admin inbox name limit');
equal(askWindow.document.getElementById('ac').maxLength, 200, 'The ask form enforces the Admin inbox contact limit');
equal(askWindow.document.getElementById('aq').maxLength, 5000, 'The ask form enforces the Admin inbox question limit');
const askCalls = [];
askWindow.fetch = async (url, options = {}) => {
  askCalls.push({ url: String(url), options });
  if (String(url).includes('/api/public/questions')) return response({ ok: true, message: 'saved to inbox' }, 201);
  if (String(url).startsWith('https://formsubmit.co/ajax/')) return response({ success: 'true' });
  assert.fail(`Unexpected ask page request ${url}`);
};
askWindow.eval(askBehavior);
await tick();
askWindow.document.getElementById('an').value = 'পরীক্ষার পাঠক';
askWindow.document.getElementById('ac').value = 'reader@example.org';
askWindow.document.getElementById('ar').value = 'ধর্মীয় নয়';
askWindow.document.getElementById('aq').value = 'এটি একটি বিস্তারিত পাঠক-প্রশ্ন।';
askWindow.document.getElementById('askbtn').click();
await tick();
equal(askCalls.length, 2, 'Question submission attempts both inbox storage and the existing email delivery');
const emailCall = askCalls.find((call) => call.url.startsWith('https://formsubmit.co/ajax/'));
const inboxCall = askCalls.find((call) => call.url.includes('/api/public/questions'));
equal(emailCall.url, 'https://formsubmit.co/ajax/www.mdrazu55555@gmail.com', 'The existing FormSubmit email target is unchanged');
equal(emailCall.options.method, 'POST', 'FormSubmit still receives the user question');
equal(inboxCall.options.method, 'POST', 'The Admin inbox receives a parallel question POST');
equal(inboxCall.options.credentials, 'omit', 'Public question POST sends no Admin credentials');
const inboxBody = JSON.parse(inboxCall.options.body);
equal(inboxBody.name, 'পরীক্ষার পাঠক', 'Admin inbox receives the question author name');
equal(inboxBody.contact, 'reader@example.org', 'Admin inbox receives private contact details');
equal(inboxBody.religiousIdentity, 'ধর্মীয় নয়', 'Admin inbox receives the private religious identity');
equal(inboxBody.body, 'এটি একটি বিস্তারিত পাঠক-প্রশ্ন।', 'Admin inbox receives the exact question text');
const emailBody = Object.fromEntries(new URLSearchParams(emailCall.options.body.toString()));
ok(!Object.keys(emailCall.options.headers).some((name) => name.toLowerCase() === 'content-type'), 'FormSubmit uses a CORS-simple form body rather than a JSON preflight');
equal(emailBody['প্রশ্ন'], inboxBody.body, 'The email retains the same question content as the Admin inbox');
ok(askWindow.document.getElementById('askm').textContent.includes('Admin inbox-এ জমা হয়েছে'), 'Success reports only the verified inbox save');
ok(!askWindow.document.getElementById('askm').textContent.includes('ইমেইলে পাঠানো হয়েছে'), 'Provider acceptance is not represented as proven inbox delivery');
equal(emailBody._url, 'https://ebrahim-ead.github.io/ead/ask.html', 'FormSubmit receives the public form URL independent of referrer policy');

// If Worker storage fails, FormSubmit acceptance is reported without claiming delivery.
const partialDom = new JSDOM(askHtml, { url: `${siteOrigin}/ead/ask.html`, runScripts: 'outside-only' });
const partialWindow = partialDom.window;
const partialCalls = [];
partialWindow.fetch = async (url, options = {}) => {
  partialCalls.push(String(url));
  if (String(url).includes('/api/public/questions')) return response({ error: 'D1 offline' }, 503);
  return response({ success: 'true' });
};
partialWindow.eval(askBehavior);
await tick();
partialWindow.document.getElementById('an').value = 'পাঠক';
partialWindow.document.getElementById('ac').value = 'reader@example.org';
partialWindow.document.getElementById('ar').value = 'ধর্মীয় নয়';
partialWindow.document.getElementById('aq').value = 'এটি আরেকটি বিস্তারিত পাঠক-প্রশ্ন।';
partialWindow.document.getElementById('askbtn').click();
await tick();
equal(partialCalls.length, 2, 'A failed Admin inbox request does not cancel the email delivery');
ok(partialWindow.document.getElementById('askm').textContent.includes('ইমেইল সেবা অনুরোধ গ্রহণ করেছে'), 'Partial delivery is clearly distinguished from dual success');
ok(!partialWindow.document.querySelector('#askm textarea, #askm a, #askm button'), 'No copy or social fallback appears when the inbox result is uncertain');

// Failures, activation requests, malformed/contradictory responses and stalled providers
// must not erase the saved Admin question or make unverifiable email delivery claims.
async function askScenario(emailResponse, options = {}) {
  const dom = new JSDOM(askHtml, { url: `${siteOrigin}/ead/ask.html`, runScripts: 'outside-only' });
  const win = dom.window;
  const realTimer = win.setTimeout.bind(win);
  win.setTimeout = (fn, ms, ...args) => realTimer(fn, ms === 15000 ? 20 : ms, ...args);
  const calls = [];
  win.fetch = (url, init = {}) => {
    calls.push(String(url));
    if (String(url).includes('/api/public/questions')) {
      return options.hangInbox ? new Promise(() => {}) : Promise.resolve(response({ok:true},201));
    }
    return options.hangEmail ? new Promise(() => {}) : Promise.resolve(emailResponse);
  };
  win.eval(askBehavior); await tick();
  win.document.getElementById('an').value = 'পরীক্ষা';
  win.document.getElementById('ac').value = 'test@example.org';
  win.document.getElementById('ar').value = 'ধর্মীয় নয়';
  win.document.getElementById('aq').value = 'এটি একটি পরীক্ষামূলক প্রশ্ন।';
  win.document.getElementById('askbtn').click();
  await new Promise(resolve => setTimeout(resolve, 60));
  return { win, calls };
}
// When the Worker handles email, the browser does not also send via FormSubmit.
async function serverMailScenario(status) {
  const dom = new JSDOM(askHtml, { url: `${siteOrigin}/ead/ask.html`, runScripts: 'outside-only' });
  const win = dom.window, calls = [];
  win.fetch = async (url) => { calls.push(String(url)); return response({ok:true, email:status}, 201); };
  win.eval(askBehavior); await tick();
  win.document.getElementById('an').value = 'পরীক্ষা';
  win.document.getElementById('ac').value = 'test@example.org';
  win.document.getElementById('ar').value = 'ধর্মীয় নয়';
  win.document.getElementById('aq').value = 'এটি একটি পরীক্ষামূলক প্রশ্ন।';
  win.document.getElementById('askbtn').click(); await tick();
  equal(calls.length, 1, 'Configured Worker never causes duplicate browser email');
  ok(win.document.getElementById('askm').textContent.includes('Admin inbox-এ জমা হয়েছে'), 'Server email result preserves inbox confirmation');
  ok(!win.document.getElementById('askm').textContent.includes('ইমেইলে পাঠানো হয়েছে'), 'Server response does not claim receipt');
  win.close();
}
await serverMailScenario('accepted');
await serverMailScenario('unavailable');
const activation = await askScenario(response({success:'false', message:'This form needs activation'}));
ok(!activation.win.document.getElementById('askm').textContent.includes('ইমেইলে পাঠানো হয়েছে'), 'An activation response is not mistaken for email delivery');
ok(activation.win.document.getElementById('askm').textContent.includes('Admin inbox-এ জমা হয়েছে'), 'Email activation failure does not hide successful inbox saving');
equal(activation.calls.length, 2, 'Activation failures do not trigger duplicate submissions');
const httpError = await askScenario(response({success:'true'}, 503));
ok(httpError.win.document.getElementById('askm').textContent.includes('ইমেইল পাঠানো নিশ্চিত নয়'), 'HTTP error is reported without claiming delivery');
ok(!httpError.win.document.querySelector('#askm textarea, #askm button, #askm a'), 'A saved question does not reveal extra fallback controls');
const hungEmail = await askScenario(null, {hangEmail:true});
ok(hungEmail.win.document.getElementById('askm').textContent.includes('Admin inbox-এ জমা হয়েছে'), 'A hanging email service does not prevent inbox confirmation');
equal(hungEmail.win.document.getElementById('askbtn').disabled, false, 'The form recovers after timeout');
equal(hungEmail.calls.length, 2, 'A timeout does not automatically send duplicates');
const hungInbox = await askScenario(response({success:'true'}), {hangInbox:true});
ok(hungInbox.win.document.getElementById('askm').textContent.includes('দুবার জমা হতে পারে'), 'An uncertain inbox outcome warns against accidental duplicate submissions');
equal(hungInbox.calls.length, 1, 'Unknown Worker outcome does not start a second email request');
for (const scenario of [activation,httpError,hungEmail,hungInbox]) scenario.win.close();

console.log(`Reader feedback browser UI: ${checks} checks passed.`);
