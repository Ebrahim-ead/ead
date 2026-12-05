#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../cloudflare-admin/worker.mjs';
import { FakeD1 } from './fake_d1.mjs';

const origin = 'https://ebrahim-ead.github.io';
const password = 'ReaderSubmission123';
const database = new FakeD1();
const env = { ADMIN_PASSWORD: password, ADMIN_ALLOWED_ORIGINS: origin, CONTENT_DB: database };
let checks = 0;
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}
function ok(value, message) {
  assert.ok(value, message);
  checks++;
}
async function call(path, { method = 'GET', token = null, requestOrigin = origin, headers = {}, body = null } = {}, runtimeEnv = env) {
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

const submission = {
  authorName: 'পাঠক-লেখক',
  contact: 'writer.private@example.org',
  title: 'নিজের লেখা পরীক্ষার শিরোনাম',
  category: 'দর্শন',
  excerpt: 'লেখাটির বিষয় ও উদ্দেশ্য বোঝায় এমন পরিচিতি।',
  body: 'এই লেখার মূল অংশে লেখকের যুক্তি, প্রেক্ষাপট এবং তথ্য বিস্তারিতভাবে দেওয়া হয়েছে।\n\nদ্বিতীয় অনুচ্ছেদে বিষয়টির ব্যাখ্যা ও প্রাসঙ্গিক আলোচনা রয়েছে।',
  sources: 'উৎস: https://example.org/book — অধ্যায় ২',
  publicationConsent: true,
};

const preflight = await call('/api/public/submissions', {
  method: 'OPTIONS',
  headers: { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
});
equal(preflight.status, 204, 'Reader-writer form preflight accepts the configured site origin');
ok(preflight.headers.get('Access-Control-Allow-Methods').includes('POST'), 'Submission CORS advertises POST');
const noOriginPreflight = await call('/api/public/submissions', {
  method: 'OPTIONS', requestOrigin: null,
  headers: { 'Access-Control-Request-Method': 'POST' },
});
equal(noOriginPreflight.status, 403, 'Submission preflight requires an allowlisted Origin');
const hostileOrigin = await call('/api/public/submissions', {
  method: 'POST', requestOrigin: 'https://attacker.example', body: submission,
});
equal(hostileOrigin.status, 403, 'Unlisted sites cannot post reader submissions');
const absentOrigin = await call('/api/public/submissions', {
  method: 'POST', requestOrigin: null, body: submission,
});
equal(absentOrigin.status, 403, 'Submission POST requires an Origin header');
const wrongContentType = await call('/api/public/submissions', {
  method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(submission),
});
equal(wrongContentType.status, 415, 'Submission endpoint accepts JSON only');
const noConsent = await call('/api/public/submissions', {
  method: 'POST', body: { ...submission, publicationConsent: false },
});
equal(noConsent.status, 400, 'Public-name publication consent is required');
const shortBody = await call('/api/public/submissions', {
  method: 'POST', body: { ...submission, body: 'ছোট লেখা' },
});
equal(shortBody.status, 400, 'The server enforces the minimum article length');
const invalidCategory = await call('/api/public/submissions', {
  method: 'POST', body: { ...submission, category: 'অজানা বিষয়' },
});
equal(invalidCategory.status, 400, 'The server rejects categories outside the form choices');
const spam = await call('/api/public/submissions', {
  method: 'POST', body: { ...submission, honeypot: 'bot-filled' },
});
equal(spam.status, 202, 'The honeypot quietly acknowledges bot submissions');
equal(database.submissions.size, 0, 'Honeypot submissions are not stored');

const accepted = await call('/api/public/submissions', { method: 'POST', body: submission });
equal(accepted.status, 201, 'Valid reader writing is accepted into the private inbox');
equal(accepted.headers.get('Access-Control-Allow-Origin'), origin, 'The response permits only the configured site origin');
const receipt = await accepted.json();
equal(receipt.status, 'pending', 'A new reader submission always starts pending');
ok(receipt.message.includes('প্রকাশিত হবে না'), 'The receipt explains that the submission is private until approval');
equal(database.submissions.size, 1, 'A valid submission creates exactly one private D1 row');
const stored = [...database.submissions.values()][0];
ok(/^reader-[a-f0-9]{32}$/.test(stored.slug), 'The generated public slug is unguessable and constrained');
equal(stored.status, 'pending', 'The stored row is pending');
equal(stored.contact, submission.contact, 'Optional contact remains available in the private record');

const noContact = { ...submission, authorName: 'যোগাযোগহীন লেখক', contact: '' };
const acceptedWithoutContact = await call('/api/public/submissions', { method: 'POST', body: noContact });
equal(acceptedWithoutContact.status, 201, 'A reader may submit writing without private contact details');
equal([...database.submissions.values()][1].contact, null, 'Empty optional contact is stored as NULL');
equal((await (await call('/api/public/submissions')).json()).submissions.length, 0, 'Pending submissions never appear in the public listing');
equal((await call(`/api/public/submissions?slug=${stored.slug}`)).status, 404, 'Pending submission details are not publicly addressable');
equal((await call('/api/feedback/submissions', { token: null })).status, 401, 'The moderation inbox requires Admin authentication');
const adminPending = await call('/api/feedback/submissions?status=pending', { token: password });
equal(adminPending.status, 200, 'Admin can list pending reader submissions');
const adminRows = (await adminPending.json()).submissions;
equal(adminRows.length, 2, 'Admin receives both private pending submissions');
const adminWithContact = adminRows.find((row) => row.authorName === submission.authorName);
const adminWithoutContact = adminRows.find((row) => row.authorName === noContact.authorName);
equal(adminWithoutContact.contact, null, 'Optional contact remains nullable in Admin output');
equal(adminWithContact.contact, submission.contact, 'Admin can review the optional contact');
equal(adminWithContact.authorName, submission.authorName, 'Admin sees the publication name');
equal(adminWithContact.body, submission.body, 'Admin can preview the submitted writing');
equal(adminWithContact.publicationConsent, true, 'Admin can verify publication consent');
equal(adminWithContact.reviewerFeedback, '', 'Admin feedback starts empty and stays private');
const savedFeedback = await call('/api/feedback/submissions/moderate', {
  method: 'POST', token: password, body: { id: stored.id, feedback: 'উৎসের উল্লেখ আরও নির্দিষ্ট করুন।' },
});
equal(savedFeedback.status, 200, 'Admin can save private feedback without changing moderation status');
const savedFeedbackBody = await savedFeedback.json();
equal(savedFeedbackBody.submission.status, 'pending', 'Saving feedback leaves the submission pending');
equal(savedFeedbackBody.submission.reviewerFeedback, 'উৎসের উল্লেখ আরও নির্দিষ্ট করুন।', 'The Admin response returns the saved feedback');
equal(database.submissions.get(stored.id).reviewer_feedback, 'উৎসের উল্লেখ আরও নির্দিষ্ট করুন।', 'Feedback is persisted on the private submission row');
const longFeedback = await call('/api/feedback/submissions/moderate', {
  method: 'POST', token: password, body: { id: stored.id, feedback: 'ক'.repeat(2001) },
});
equal(longFeedback.status, 400, 'The server enforces the reviewer-feedback length limit');
const emptyAction = await call('/api/feedback/submissions/moderate', {
  method: 'POST', token: password, body: { id: stored.id },
});
equal(emptyAction.status, 400, 'The moderation endpoint requires a status or feedback update');

const invalidId = await call('/api/feedback/submissions/moderate', {
  method: 'POST', token: password, body: { id: 'unknown', status: 'approved' },
});
equal(invalidId.status, 400, 'Moderation rejects an invalid submission ID');
const approval = await call('/api/feedback/submissions/moderate', {
  method: 'POST', token: password, body: { id: stored.id, status: 'approved' },
});
equal(approval.status, 200, 'Admin can approve and publish a reader submission');
const approvalBody = await approval.json();
equal(approvalBody.submission.status, 'approved', 'Approval updates the moderation status');
equal(approvalBody.submission.reviewerFeedback, 'উৎসের উল্লেখ আরও নির্দিষ্ট করুন।', 'Approval preserves saved Admin feedback');
ok(Boolean(approvalBody.submission.publishedAt), 'Approval sets the public publication timestamp');
const publicListingResponse = await call('/api/public/submissions');
equal(publicListingResponse.status, 200, 'Approved submissions are available without an Admin token');
const publicListing = (await publicListingResponse.json()).submissions;
equal(publicListing.length, 1, 'Only approved submissions appear in the public listing');
equal(publicListing[0].authorName, submission.authorName, 'Public attribution preserves the author name supplied in the form');
equal(publicListing[0].title, submission.title, 'The public listing includes approved title metadata');
for (const privateField of ['contact', 'body', 'sources', 'id', 'publicationConsent', 'reviewerFeedback']) {
  ok(!Object.hasOwn(publicListing[0], privateField), `Public listing omits ${privateField}`);
}
const publicDetailResponse = await call(`/api/public/submissions?slug=${stored.slug}`);
equal(publicDetailResponse.status, 200, 'Readers can open an approved submission');
const publicDetail = (await publicDetailResponse.json()).submission;
equal(publicDetail.authorName, submission.authorName, 'The approved reader detail keeps the submitted author attribution');
equal(publicDetail.body, submission.body, 'The approved reader detail contains the writing');
equal(publicDetail.sources, submission.sources, 'The approved reader detail may display author-provided sources');
ok(!Object.hasOwn(publicDetail, 'contact'), 'Public detail never returns private contact information');
ok(!Object.hasOwn(publicDetail, 'id'), 'Public detail does not expose the moderation ID');
ok(!Object.hasOwn(publicDetail, 'reviewerFeedback'), 'Public detail never returns private Admin feedback');
const malformedSlug = await call('/api/public/submissions?slug=reader-not-a-valid-id');
equal(malformedSlug.status, 400, 'Public detail rejects malformed reader slugs');

const hostileModeration = await call('/api/feedback/submissions/moderate', {
  method: 'POST', token: password, requestOrigin: 'https://attacker.example',
  body: { id: stored.id, status: 'rejected' },
});
equal(hostileModeration.status, 403, 'Admin moderation checks its allowed Origin');
const reject = await call('/api/feedback/submissions/moderate', {
  method: 'POST', token: password, body: { id: stored.id, status: 'rejected' },
});
equal(reject.status, 200, 'Admin can reject a submission that was already approved');
equal((await (await call('/api/public/submissions')).json()).submissions.length, 0, 'Rejected writing disappears from the public feed');
equal((await call(`/api/public/submissions?slug=${stored.slug}`)).status, 404, 'Rejected writing is no longer publicly addressable');

const migration = readFileSync(new URL('../cloudflare-admin/migrations/0003_reader_submissions.sql', import.meta.url), 'utf8');
ok(migration.includes('CREATE TABLE IF NOT EXISTS reader_submissions'), 'Migration creates a separate reader-submissions inbox');
ok(migration.includes('contact TEXT CHECK (contact IS NULL'), 'Migration stores private contact as optional');
ok(migration.includes('reviewer_feedback TEXT NOT NULL DEFAULT'), 'Migration provides a private Admin feedback field');
ok(migration.includes("CHECK (status IN ('pending', 'approved', 'rejected'))"), 'Migration constrains moderation states');
ok(migration.includes('reader_submissions_public'), 'Migration indexes only approved-feed lookups by status and publish time');
const formHtml = readFileSync(new URL('../submit-writing.html', import.meta.url), 'utf8');
ok(formHtml.includes('id="reader-submission-form"'), 'The public submission form page is present');
ok(formHtml.includes('name="publicationConsent" type="checkbox" required'), 'The form requires explicit publication consent');
ok(formHtml.includes('name="contact" type="text" maxlength="200" autocomplete="email"'), 'The contact field is optional in the form');
ok(formHtml.includes('name="authorName" type="text" maxlength="80" required'), 'The public author name is required');
ok(formHtml.includes('assets/submit-writing.js?v=1'), 'The page loads its safe public submission client');

console.log(`Reader submissions backend/Worker: ${checks} checks passed.`);
