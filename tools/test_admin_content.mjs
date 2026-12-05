#!/usr/bin/env node
import assert from 'node:assert/strict';
import { FakeD1 } from './fake_d1.mjs';
import { validateArticle } from '../cloudflare-admin/functions/_shared/article.mjs';
import { listAdminContent, listPublishedContent, getPublishedContent, saveAdminContent } from '../cloudflare-admin/functions/_shared/content-store.mjs';
import { onRequestPost as submitPost } from '../cloudflare-admin/functions/api/content/submit.js';
import { onRequestGet as recordsGet } from '../cloudflare-admin/functions/api/content/records.js';
import { onRequestGet as publicContentGet } from '../cloudflare-admin/functions/api/public/content.js';

const origin = 'https://ebrahim-ead.github.io';
const password = 'D1-Test-Password-20';
const db = new FakeD1();
const env = { ADMIN_PASSWORD: password, ADMIN_ALLOWED_ORIGINS: origin, CONTENT_DB: db };
const fixture = validateArticle({
  kind: 'article',
  slug: 'direct-publish-test',
  title: 'সরাসরি প্রকাশ পরীক্ষা',
  category: 'দর্শন',
  subtitle: 'Worker/D1 integration',
  excerpt: 'D1 থেকে জনসাধারণের পাতায় প্রকাশের পরীক্ষা।',
  introduction: 'প্রথম অনুচ্ছেদ।',
  sections: [{ heading: 'পরীক্ষা', body: 'নিরাপদ লেখা।' }],
  conclusion: '',
  references: [{ title: 'নমুনা উৎস', url: 'https://example.org/source' }],
});
let checks = 0;
function ok(value, message) {
  assert.ok(value, message);
  checks++;
}
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}

async function submit(input, { token = password, requestOrigin = origin, contentType = 'application/json', runtimeEnv = env, rawBody = null } = {}) {
  const headers = new Headers({ Origin: requestOrigin, 'Content-Type': contentType });
  if (token !== null) headers.set('X-Ead-Admin-Token', encodeURIComponent(token));
  const request = new Request('https://ead-content-admin.example.workers.dev/api/content/submit', {
    method: 'POST', headers, body: rawBody === null ? JSON.stringify(input) : rawBody,
  });
  return submitPost({ request, env: runtimeEnv, data: {} });
}

async function publicRead(search = '', runtimeEnv = env) {
  const url = new URL('https://ead-content-admin.example.workers.dev/api/public/content');
  if (search) url.searchParams.set('slug', search);
  return publicContentGet({ request: new Request(url), env: runtimeEnv, params: {}, data: {} });
}

const badPassword = await submit({ article: fixture, status: 'published' }, { token: 'not-the-admin-password' });
equal(badPassword.status, 401, 'The direct-publish endpoint still requires the admin password');
const badOrigin = await submit({ article: fixture, status: 'published' }, { requestOrigin: 'https://attacker.example' });
equal(badOrigin.status, 403, 'Admin writes reject unlisted browser origins');
const badType = await submit({ article: fixture, status: 'published' }, { contentType: 'text/plain' });
equal(badType.status, 415, 'Admin writes require JSON');
const badJson = await submit(null, { rawBody: '{' });
equal(badJson.status, 400, 'Malformed JSON is rejected');

const draftResponse = await submit({ article: fixture, status: 'draft' });
equal(draftResponse.status, 201, 'A new draft is stored in D1');
const draftResult = await draftResponse.json();
equal(draftResult.record.status, 'draft', 'The saved draft is returned to the admin');
equal(Object.hasOwn(draftResult, 'contentUrl'), false, 'Draft responses do not advertise a public reader URL');
equal((await listAdminContent(env)).length, 1, 'The authenticated content library reads D1 records');
equal((await listPublishedContent(env)).length, 0, 'Draft content never enters the public query');
const duplicateCreate = await submit({ article: validateArticle({ ...fixture, title: 'অন্য লেখা, একই slug' }), status: 'published' });
equal(duplicateCreate.status, 409, 'Creating new content cannot silently overwrite an existing D1 slug');
equal((await listAdminContent(env))[0].title, fixture.title, 'A slug collision leaves the original private draft unchanged');
const invalidArticle = await submit({ article: { ...fixture, title: '' }, status: 'published' });
equal(invalidArticle.status, 400, 'Invalid article fields are reported as client validation errors');
const draftPublic = await publicRead('');
equal(draftPublic.status, 200, 'Public listing remains available while drafts exist');
equal((await draftPublic.json()).records.length, 0, 'Anonymous public listing never exposes drafts');
const privateRecord = await publicRead(fixture.slug);
equal(privateRecord.status, 404, 'A draft cannot be fetched by its public slug');
const missingIdentity = await recordsGet({ request: new Request('https://worker.example/api/content/records'), env, data: {} });
equal(missingIdentity.status, 401, 'The admin records endpoint requires middleware identity');

const publishedResponse = await submit({ article: fixture, status: 'published', originalSlug: fixture.slug });
equal(publishedResponse.status, 200, 'Publishing an existing draft updates its D1 record');
const publishedResult = await publishedResponse.json();
equal(publishedResult.record.status, 'published', 'The publish action sets published status');
equal(publishedResult.message, 'প্রকাশিত হয়েছে—প্রবন্ধটি প্রবন্ধ সংকলনের নিয়মিত তালিকায় যুক্ত হয়েছে।', 'Admin articles announce their regular article-collection placement');
equal(publishedResult.contentUrl, `${origin}/ead/own-writing.html?slug=${fixture.slug}`, 'The returned public URL points to the GitHub Pages reader route');
const publicSummary = (await (await publicRead('')).json()).records[0];
equal((await listPublishedContent(env)).length, 1, 'Published records are queryable without authentication');
equal(publicSummary.slug, fixture.slug, 'Public listing includes the published slug');
equal(Object.hasOwn(publicSummary, 'article'), false, 'Public listings omit full article bodies');
equal(publicSummary.searchText.includes(fixture.title), true, 'Public listing keeps a compact search field');
const publicDetail = (await (await publicRead(fixture.slug)).json()).record;
equal(publicDetail.slug, fixture.slug, 'Public detail lookup returns the published record');
equal(publicDetail.article.title, fixture.title, 'Public detail responses include the full article body');

const originalPublishedAt = publishedResult.record.publishedAt;
const revised = validateArticle({ ...fixture, title: 'শিরোনাম সংশোধিত' });
const updated = await saveAdminContent(env, { article: revised, status: 'published', originalSlug: fixture.slug });
equal(updated.created, false, 'An edit updates the existing D1 record');
equal(updated.record.publishedAt, originalPublishedAt, 'Editing published content preserves its original publication date');

const renamedArticle = validateArticle({ ...revised, slug: 'direct-publish-renamed' });
const renamed = await saveAdminContent(env, { article: renamedArticle, status: 'published', originalSlug: fixture.slug });
equal(renamed.created, false, 'Changing the slug renames the record instead of duplicating it');
equal(await getPublishedContent(env, fixture.slug), null, 'The previous slug stops resolving after an intentional rename');
equal((await getPublishedContent(env, renamedArticle.slug)).slug, renamedArticle.slug, 'The new slug resolves after rename');
equal(db.rows.size, 1, 'A rename leaves no orphaned duplicate row');

const second = validateArticle({ ...fixture, slug: 'direct-publish-other', title: 'অন্য লেখা' });
await saveAdminContent(env, { article: second, status: 'published' });
await assert.rejects(
  saveAdminContent(env, { article: validateArticle({ ...renamedArticle, slug: second.slug }), status: 'published', originalSlug: renamedArticle.slug }),
  (error) => error.status === 409,
  'A slug collision is rejected without overwriting another article',
);
equal((await getPublishedContent(env, second.slug)).title, second.title, 'Slug collision leaves existing content intact');

await saveAdminContent(env, { article: renamedArticle, status: 'draft', originalSlug: renamedArticle.slug });
equal(await getPublishedContent(env, renamedArticle.slug), null, 'Unpublishing a record removes it from public reads');
equal((await listPublishedContent(env)).length, 1, 'Only the other published record remains public');
const invalidStatus = await submit({ article: fixture, status: 'pending' });
equal(invalidStatus.status, 400, 'Unsupported content status is rejected');
const missingDatabase = await submit({ article: fixture, status: 'published' }, { runtimeEnv: { ...env, CONTENT_DB: undefined } });
equal(missingDatabase.status, 503, 'The API fails closed with an actionable error when the D1 binding is missing');
const publicMissingDb = await publicRead('', { ...env, CONTENT_DB: undefined });
equal(publicMissingDb.status, 503, 'Public reads fail safely when D1 is not bound');

console.log(`Admin D1 direct publish: ${checks} checks passed.`);
