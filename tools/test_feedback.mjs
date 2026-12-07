#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../cloudflare-admin/worker.mjs';
import { FakeD1 } from './fake_d1.mjs';
import { validateArticle } from '../cloudflare-admin/functions/_shared/article.mjs';
import { saveAdminContent } from '../cloudflare-admin/functions/_shared/content-store.mjs';
import { isStaticArticleAvailable, isStaticArticleSlug } from '../cloudflare-admin/functions/_shared/article-access.mjs';

const origin = 'https://ebrahim-ead.github.io';
const password = 'FeedbackTest1234';
const database = new FakeD1();
const env = {
  ADMIN_PASSWORD: password,
  ADMIN_ALLOWED_ORIGINS: origin,
  CONTENT_DB: database,
};
let checks = 0;
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}
function ok(value, message) {
  assert.ok(value, message);
  checks++;
}
async function call(path, {
  method = 'GET', token = null, requestOrigin = origin, headers = {}, body = null,
} = {}, runtimeEnv = env) {
  const requestHeaders = new Headers(headers);
  if (requestOrigin) requestHeaders.set('Origin', requestOrigin);
  if (token !== null) requestHeaders.set('X-Ead-Admin-Token', encodeURIComponent(token));
  if (body !== null && !requestHeaders.has('Content-Type')) requestHeaders.set('Content-Type', 'application/json');
  return worker.fetch(new Request(`https://ead-content-admin.www-mdrazu55555.workers.dev${path}`, {
    method,
    headers: requestHeaders,
    ...(body === null ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  }), runtimeEnv);
}

const article = validateArticle({
  kind: 'article', slug: 'reader-question-test', title: 'মন্তব্য ও উত্তর পরীক্ষা', category: 'দর্শন',
  excerpt: 'মডারেশন ও privacy পরীক্ষা।', introduction: 'একটি public article fixture.',
  sections: [{ heading: 'মূল অংশ', body: 'নিরাপদ লেখা।' }],
});
const page = validateArticle({
  ...article, kind: 'page', slug: 'reader-info-page', title: 'সাধারণ তথ্যপাতা',
});
const draft = validateArticle({
  ...article, slug: 'reader-private-draft', title: 'ব্যক্তিগত খসড়া',
});
await saveAdminContent(env, { article, status: 'published' });
await saveAdminContent(env, { article: page, status: 'published' });
await saveAdminContent(env, { article: draft, status: 'draft' });

const commentPreflight = await call('/api/public/comments', {
  method: 'OPTIONS',
  headers: {
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'content-type',
  },
});
equal(commentPreflight.status, 204, 'Public comment write preflight is allowed for the configured site');
ok(commentPreflight.headers.get('Access-Control-Allow-Methods').includes('POST'), 'Comment CORS explicitly allows the POST method');
const readOnlyPreflight = await call('/api/public/content', {
  method: 'OPTIONS', token: null,
  headers: { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
});
equal(readOnlyPreflight.status, 403, 'The existing public content API stays read-only');
const questionPreflight = await call('/api/public/questions', {
  method: 'OPTIONS',
  headers: { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
});
equal(questionPreflight.status, 204, 'Question submissions have a site-origin-only public CORS preflight');
const answersPreflight = await call('/api/public/answers', {
  method: 'OPTIONS',
  headers: { 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'accept' },
});
equal(answersPreflight.status, 204, 'The public Q&A archive exposes a read-only CORS preflight');
const hostilePreflight = await call('/api/public/comments', {
  method: 'OPTIONS', requestOrigin: 'https://attacker.example',
  headers: { 'Access-Control-Request-Method': 'POST' },
});
equal(hostilePreflight.status, 403, 'Unlisted browser origins cannot submit reader feedback');

const staticCommentSlugs = [
  'universe-infinite', 'ithna-ashari-shia-aqeedah', 'abu-tahir-al-jannabi', 'bible-alcohol',
  'jesus-bible-quran', 'bible-science-analysis', 'muslim-inventions', 'islam-spread-history',
  'quran-compilation-history', 'four-pillars-logic', 'logic', 'quran-science',
  'contingency-argument', 'filistin-tarihi', 'filistin-dharma-gurutto', 'makkah-1979',
];
for (const slug of staticCommentSlugs) {
  ok(isStaticArticleSlug(slug), `${slug} is in the static article allowlist`);
  const commentsResponse = await call(`/api/public/comments?slug=${slug}`);
  equal(commentsResponse.status, isStaticArticleAvailable(slug) ? 200 : 404, `${slug} comment reads follow its publication gate`);
}
const staticCommentsEmpty = await call('/api/public/comments?slug=bible-alcohol');
equal(staticCommentsEmpty.status, 200, 'A published static article can load its comments');
equal(staticCommentsEmpty.headers.get('Access-Control-Allow-Origin'), origin, 'Public comments permit the configured GitHub Pages origin');
equal((await staticCommentsEmpty.json()).comments.length, 0, 'A new article has no public comments');
const unknownArticle = await call('/api/public/comments?slug=not-an-article');
equal(unknownArticle.status, 404, 'Unknown slugs cannot create a public comment target');
const dynamicPage = await call('/api/public/comments?slug=reader-info-page');
equal(dynamicPage.status, 404, 'Dynamic general pages are not treated as articles');
const privateDraft = await call('/api/public/comments?slug=reader-private-draft');
equal(privateDraft.status, 404, 'A private D1 draft cannot be used as a public comment target');
ok(!isStaticArticleAvailable('universe-infinite', Date.parse('2026-10-31T00:00:00Z')), 'The future static release stays closed at the site schedule date');
ok(isStaticArticleAvailable('universe-infinite', Date.parse('2026-12-05T12:00:00+06:00')), 'The scheduled article becomes available at its release time');
const scheduledStatic = await call('/api/public/comments?slug=universe-infinite');
equal(scheduledStatic.status, isStaticArticleAvailable('universe-infinite') ? 200 : 404, 'Static comment access follows the article release clock');

const commentInput = { slug: article.slug, name: 'পাঠক ১', body: 'এই লেখাটি নিয়ে একটি প্রাসঙ্গিক মন্তব্য।' };
const noOriginComment = await call('/api/public/comments', { method: 'POST', requestOrigin: null, body: commentInput });
equal(noOriginComment.status, 403, 'Anonymous feedback writes require a configured Origin header');
const invalidOriginComment = await call('/api/public/comments', { method: 'POST', requestOrigin: 'https://attacker.example', body: commentInput });
equal(invalidOriginComment.status, 403, 'Comment writes reject an unlisted Origin');
const wrongTypeComment = await call('/api/public/comments', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(commentInput) });
equal(wrongTypeComment.status, 415, 'Comment writes require JSON');
const invalidComment = await call('/api/public/comments', { method: 'POST', body: { ...commentInput, name: '' } });
equal(invalidComment.status, 400, 'Comment name is required');
const newCommentResponse = await call('/api/public/comments', { method: 'POST', body: commentInput });
equal(newCommentResponse.status, 201, 'A valid reader comment is saved pending Admin moderation');
const newComment = await newCommentResponse.json();
equal(newComment.ok, true, 'The public form receives an accepted confirmation');
const beforeApproval = await call(`/api/public/comments?slug=${article.slug}`);
equal((await beforeApproval.json()).comments.length, 0, 'Pending comments are never returned to readers');
const noAuthComments = await call('/api/feedback/comments', { token: null });
equal(noAuthComments.status, 401, 'The moderation inbox requires the Admin password');
const adminComments = await call('/api/feedback/comments?status=pending', { token: password });
equal(adminComments.status, 200, 'Admin can list pending comments');
const pendingComment = (await adminComments.json()).comments[0];
equal(pendingComment.name, commentInput.name, 'The Admin inbox receives the submitted commenter name');
equal(pendingComment.body, commentInput.body, 'The Admin inbox receives the submitted comment');
equal(pendingComment.status, 'pending', 'New comments begin in pending moderation');

const approveComment = await call('/api/feedback/comments/moderate', {
  method: 'POST', token: password, body: { id: pendingComment.id, status: 'approved' },
});
equal(approveComment.status, 200, 'Admin can approve a reader comment');
const publicComment = (await (await call(`/api/public/comments?slug=${article.slug}`)).json()).comments[0];
equal(publicComment.name, commentInput.name, 'An approved comment displays the submitted name');
equal(publicComment.body, commentInput.body, 'An approved comment appears below the correct article');
ok(!Object.hasOwn(publicComment, 'contact'), 'Public comments contain no private contact details');
const rejectComment = await call('/api/feedback/comments/moderate', {
  method: 'POST', token: password, body: { id: pendingComment.id, status: 'rejected' },
});
equal(rejectComment.status, 200, 'Admin can remove a previously approved comment from public view');
equal((await (await call(`/api/public/comments?slug=${article.slug}`)).json()).comments.length, 0, 'Rejected comments disappear from the public article');
const untrustedModeration = await call('/api/feedback/comments/moderate', {
  method: 'POST', token: password, requestOrigin: 'https://attacker.example',
  body: { id: pendingComment.id, status: 'approved' },
});
equal(untrustedModeration.status, 403, 'The Admin moderation endpoint checks its allowed Origin');

const question = {
  name: 'প্রশ্নকারী', contact: 'reader@example.org', topic: 'দর্শন',
  religiousIdentity: 'বলতে চাই না', body: 'একটি বিস্তারিত পাঠক-প্রশ্ন এখানে লেখা হয়েছে।',
};
// The optional server-side sender never needs browser credentials and never rolls back storage.
const emailDb = new FakeD1();
const emailEnv = { ...env, CONTENT_DB: emailDb, BREVO_API_KEY: 'test-key', BREVO_SENDER_EMAIL: 'verified@example.org' };
const originalFetch = globalThis.fetch;
const sentMail = [];
try {
  globalThis.fetch = async (url, init) => {
    sentMail.push({ url: String(url), init });
    return new Response(JSON.stringify({ messageId: '<test>' }), { status: 201 });
  };
  let res = await call('/api/public/questions', { method: 'POST', body: question }, emailEnv);
  let ack = await res.json();
  equal(res.status, 201, 'Brevo acceptance follows successful Admin inbox storage');
  equal(ack.email, 'accepted', 'API reports provider acceptance, not delivered');
  equal(sentMail.length, 1, 'One question sends one provider request');
  equal(sentMail[0].url, 'https://api.brevo.com/v3/smtp/email', 'The transactional API is the fixed endpoint');
  const mail = JSON.parse(sentMail[0].init.body);
  equal(mail.sender.email, 'verified@example.org', 'Only the configured sender can be used');
  equal(mail.to[0].email, 'www.mdrazu55555@gmail.com', 'Recipient cannot be supplied by a public request');
  ok(mail.textContent.includes(question.body) && mail.textContent.includes(question.contact), 'The notification contains the submitted question and contact');
  ok(!JSON.stringify(ack).includes('test-key'), 'The API response never exposes credentials');
  globalThis.fetch = async () => { throw new Error('provider down'); };
  res = await call('/api/public/questions', { method: 'POST', body: question }, emailEnv);
  ack = await res.json();
  equal(res.status, 201, 'Provider failure does not roll back a saved question');
  equal(ack.email, 'unavailable', 'Provider failure is not reported as delivery');
  const saved = await call('/api/feedback/questions?status=pending', { token: password }, emailEnv);
  equal((await saved.json()).questions.length, 2, 'Both accepted and failed notifications remain in Admin inbox');
  res = await call('/api/public/questions', { method: 'POST', body: { ...question, honeypot: 'bot' } }, emailEnv);
  equal((await res.json()).email, 'suppressed', 'Honeypot submissions never invoke a fallback email');
  res = await call('/api/public/questions', { method: 'POST', body: question }, { ...emailEnv, BREVO_SENDER_EMAIL: '' });
  equal((await res.json()).email, 'unavailable', 'Partially configured email does not trigger another provider');
} finally { globalThis.fetch = originalFetch; }

const noOriginQuestion = await call('/api/public/questions', { method: 'POST', requestOrigin: null, body: question });
equal(noOriginQuestion.status, 403, 'Question writes also require the approved site Origin');
const badQuestion = await call('/api/public/questions', { method: 'POST', body: { ...question, contact: '' } });
equal(badQuestion.status, 400, 'Question submissions retain the required contact field');
const acceptedQuestion = await call('/api/public/questions', { method: 'POST', body: question });
equal(acceptedQuestion.status, 201, 'A valid question enters the private Admin inbox');
const questionAck = await acceptedQuestion.json();
equal(questionAck.ok, true, 'The question API confirms a successful inbox insert');
const noAnswerYet = await call('/api/public/answers');
equal(noAnswerYet.headers.get('Access-Control-Allow-Origin'), origin, 'The answers page can read the public Worker API cross-origin');
equal((await noAnswerYet.json()).answers.length, 0, 'Pending questions are excluded from the public answers page');
const adminQuestionResponse = await call('/api/feedback/questions?status=pending', { token: password });
equal(adminQuestionResponse.status, 200, 'Admin can read the private question inbox');
const adminQuestion = (await adminQuestionResponse.json()).questions[0];
equal(adminQuestion.contact, question.contact, 'Contact details remain available to Admin');
equal(adminQuestion.religiousIdentity, question.religiousIdentity, 'Religious identity remains available to Admin only');
equal(adminQuestion.status, 'pending', 'A newly submitted question starts pending');
const noAnswerApproval = await call('/api/feedback/questions/moderate', {
  method: 'POST', token: password,
  body: { id: adminQuestion.id, status: 'approved', answer: '' },
});
equal(noAnswerApproval.status, 400, 'Admin cannot publish a question without writing an answer');
const savedDraftAnswer = await call('/api/feedback/questions/moderate', {
  method: 'POST', token: password,
  body: { id: adminQuestion.id, status: 'pending', answer: 'উত্তরের একটি খসড়া।' },
});
equal(savedDraftAnswer.status, 200, 'Admin can save an unpublished answer draft');
equal((await (await call('/api/public/answers')).json()).answers.length, 0, 'A saved answer draft remains private');
const publishAnswer = await call('/api/feedback/questions/moderate', {
  method: 'POST', token: password,
  body: { id: adminQuestion.id, status: 'approved', answer: 'প্রশ্নটির অনুমোদিত উত্তর এখানে দেওয়া হয়েছে।' },
});
equal(publishAnswer.status, 200, 'Admin can approve a question and publish its written answer');
const answerRows = (await (await call('/api/public/answers')).json()).answers;
equal(answerRows.length, 1, 'Only the approved question-answer pair reaches the public archive');
equal(answerRows[0].question, question.body, 'The public archive displays the reader question');
equal(answerRows[0].answer, 'প্রশ্নটির অনুমোদিত উত্তর এখানে দেওয়া হয়েছে।', 'The public archive displays the Admin answer');
equal(answerRows[0].topic, question.topic, 'Public Q&A includes only its topic metadata');
for (const privateField of ['name', 'contact', 'religiousIdentity']) {
  ok(!Object.hasOwn(answerRows[0], privateField), `The public answers API omits private ${privateField} data`);
}
const rejectQuestion = await call('/api/feedback/questions/moderate', {
  method: 'POST', token: password,
  body: { id: adminQuestion.id, status: 'rejected', answer: '' },
});
equal(rejectQuestion.status, 200, 'Admin can unpublish a previously approved answer');
equal((await (await call('/api/public/answers')).json()).answers.length, 0, 'Rejected questions are removed from the public answers page');

const spamQuestion = await call('/api/public/questions', {
  method: 'POST', body: { ...question, honeypot: 'bot-filled' },
});
equal(spamQuestion.status, 202, 'A filled honeypot receives a quiet acceptance without storing spam');
equal((await (await call('/api/feedback/questions?status=all', { token: password })).json()).questions.length, 1, 'Honeypot spam does not enter the Admin inbox');
const spamComment = await call('/api/public/comments', {
  method: 'POST', body: { ...commentInput, honeypot: 'bot-filled' },
});
equal(spamComment.status, 202, 'Comment honeypot submissions are silently discarded');

const missingDatabase = await call('/api/public/questions', { method: 'POST', body: question }, { ...env, CONTENT_DB: undefined });
equal(missingDatabase.status, 503, 'Public feedback fails clearly when the D1 binding is not configured');
const migration = readFileSync(new URL('../cloudflare-admin/migrations/0002_reader_feedback.sql', import.meta.url), 'utf8');
ok(migration.includes("CREATE TABLE IF NOT EXISTS article_comments"), 'Feedback migration creates the comment table');
ok(migration.includes("CREATE TABLE IF NOT EXISTS reader_questions"), 'Feedback migration creates the question inbox table');
ok(migration.includes("CHECK (status IN ('pending', 'approved', 'rejected'))"), 'Feedback tables constrain moderation states');
ok(migration.includes('religious_identity TEXT NOT NULL'), 'Question metadata stores religious identity privately for Admin review');

console.log(`Reader feedback backend/Worker: ${checks} checks passed.`);
