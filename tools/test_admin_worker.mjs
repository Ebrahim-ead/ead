#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../cloudflare-admin/worker.mjs';
import { FakeD1 } from './fake_d1.mjs';
import { validateArticle } from '../cloudflare-admin/functions/_shared/article.mjs';

const origin = 'https://ebrahim-ead.github.io';
const password = 'R8!xq-4Vn2';
const assetRequests = [];
const db = new FakeD1();
const env = {
  ADMIN_PASSWORD: password,
  ADMIN_ALLOWED_ORIGINS: origin,
  CONTENT_DB: db,
  CONTENT_DB_EXPECTED_NAME: 'eadd1',
  CONTENT_DB_EXPECTED_ID: 'd63b188d-43d4-406f-9473-b0413217b2b3',
  ASSETS: {
    async fetch(request) {
      assetRequests.push(new URL(request.url).pathname);
      return new Response('asset', { headers: { 'Content-Type': 'text/plain' } });
    },
  },
};
let checks = 0;
function ok(value, message) {
  assert.ok(value, message);
  checks++;
}
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}
async function call(path, { method = 'GET', token = password, requestOrigin = origin, headers = {}, body = null } = {}, runtimeEnv = env) {
  const requestHeaders = new Headers(headers);
  if (requestOrigin) requestHeaders.set('Origin', requestOrigin);
  if (token !== null) requestHeaders.set('X-Ead-Admin-Token', encodeURIComponent(token));
  return worker.fetch(new Request(`https://ead-content-admin.www-mdrazu55555.workers.dev${path}`, {
    method, headers: requestHeaders, body,
  }), runtimeEnv);
}

const authorized = await call('/api/auth');
equal(authorized.status, 200, 'Worker routes authenticated requests to the auth endpoint');
equal(authorized.headers.get('Access-Control-Allow-Origin'), origin, 'Worker API returns the allowed GitHub Pages origin');
const authBody = await authorized.json();
equal(authBody.publishFlow, 'Cloudflare Worker → D1 direct publish', 'Auth reports the tokenless direct-publish workflow');
ok(!Object.hasOwn(authBody, 'repository'), 'The admin API no longer advertises a GitHub publishing dependency');

const rejectedPassword = await call('/api/auth', { token: 'incorrect-password' });
equal(rejectedPassword.status, 401, 'Worker rejects an incorrect password');
const rejectedOrigin = await call('/api/auth', { requestOrigin: 'https://attacker.example' });
equal(rejectedOrigin.status, 403, 'Worker rejects an unlisted admin Origin');
ok(!rejectedOrigin.headers.has('Access-Control-Allow-Origin'), 'Worker does not grant admin CORS to an unlisted Origin');

const preflight = await call('/api/content/submit', {
  method: 'OPTIONS', token: null,
  headers: {
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'content-type, x-ead-admin-token',
  },
});
equal(preflight.status, 204, 'Worker handles the password-protected admin preflight without a password');
ok(preflight.headers.get('Access-Control-Allow-Methods').includes('POST'), 'Admin preflight advertises the submit method');

const article = validateArticle({
  kind: 'article', slug: 'worker-direct-test', title: 'Worker সরাসরি প্রকাশ', category: 'দর্শন',
  excerpt: 'Worker থেকে D1-এ প্রকাশের পরীক্ষা।', introduction: 'ভূমিকা।',
  sections: [{ heading: 'পরীক্ষা', body: 'লেখা।' }],
});
const recordsBefore = await call('/api/content/records');
equal(recordsBefore.status, 200, 'Authenticated content-library reads use D1');
equal((await recordsBefore.json()).records.length, 0, 'The initial D1 library is empty');
const schemaHealth = await call('/api/content/health');
equal(schemaHealth.status, 200, 'The Worker routes authenticated schema-health checks');
const schemaData = await schemaHealth.json();
equal(schemaData.status, 'ready', 'The Worker reports a complete D1 schema and matching configured database identity');
equal(schemaData.schemaVersion, '0006', 'The health contract identifies the alias and activity-log migration');
equal(schemaData.database.expectedId, 'd63b188d-43d4-406f-9473-b0413217b2b3', 'Health shows the expected non-secret D1 identifier for operator cross-checking');
const activityRoute = await call('/api/content/activity');
equal(activityRoute.status, 200, 'The Worker routes authenticated Admin activity requests');
equal((await activityRoute.json()).events.length, 0, 'An empty Admin activity feed is returned as a valid list');
const unauthenticatedActivity = await call('/api/content/activity', { token: null });
equal(unauthenticatedActivity.status, 401, 'The Worker never exposes the Admin activity log anonymously');
const unauthenticatedSchemaHealth = await call('/api/content/health', { token: null });
equal(unauthenticatedSchemaHealth.status, 401, 'Worker schema health requires the admin password');
const unsupportedHealthMethod = await call('/api/content/health', { method: 'POST' });
equal(unsupportedHealthMethod.status, 405, 'Schema health allows only GET');

const draftResponse = await call('/api/content/submit', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ article, status: 'draft' }),
});
equal(draftResponse.status, 201, 'Worker saves a new draft directly to D1');
equal((await draftResponse.json()).record.status, 'draft', 'The Worker returns the saved draft status');
const removableArticle = validateArticle({ ...article, slug: 'worker-draft-to-delete', title: 'Worker খসড়া মুছে ফেলা' });
const removableDraftResponse = await call('/api/content/submit', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ article: removableArticle, status: 'draft' }),
});
equal(removableDraftResponse.status, 201, 'Worker can store a separate draft for deletion checks');
const unauthenticatedDelete = await call('/api/content/delete', {
  method: 'POST', token: null, headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ slug: removableArticle.slug }),
});
equal(unauthenticatedDelete.status, 401, 'Worker draft deletion requires admin authentication');
const removedDraftResponse = await call('/api/content/delete', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ slug: removableArticle.slug }),
});
equal(removedDraftResponse.status, 200, 'Worker exposes the protected draft-delete endpoint');
equal((await removedDraftResponse.json()).slug, removableArticle.slug, 'Worker returns the deleted draft slug');
const deletedRecords = await call('/api/content/records');
equal((await deletedRecords.json()).records.length, 1, 'A deleted draft disappears from the D1 admin library');
const wrongMethodDelete = await call('/api/content/delete', { method: 'GET' });
equal(wrongMethodDelete.status, 405, 'Worker deletion route rejects methods other than POST');
const publicDrafts = await call('/api/public/content', { token: null });
equal(publicDrafts.status, 200, 'Public content endpoint does not require admin-password authentication');
equal(publicDrafts.headers.get('Access-Control-Allow-Origin'), origin, 'Public endpoint grants CORS only to the configured site');
equal((await publicDrafts.json()).records.length, 0, 'The public endpoint never returns drafts');
const publicDraftLookup = await call(`/api/public/content?slug=${article.slug}`, { token: null });
equal(publicDraftLookup.status, 404, 'Draft detail is not publicly addressable');

const publicPreflight = await call('/api/public/content', {
  method: 'OPTIONS', token: null,
  headers: {
    'Access-Control-Request-Method': 'GET',
    'Access-Control-Request-Headers': 'accept',
  },
});
equal(publicPreflight.status, 204, 'The anonymous read endpoint answers its public CORS preflight');
equal(publicPreflight.headers.get('Access-Control-Allow-Methods'), 'GET, OPTIONS', 'Public CORS permits only anonymous reads');
const deniedPublicWrite = await call('/api/public/content', {
  method: 'OPTIONS', token: null,
  headers: { 'Access-Control-Request-Method': 'POST' },
});
equal(deniedPublicWrite.status, 403, 'The public endpoint does not advertise or accept browser writes');
const rejectedPublicOrigin = await call('/api/public/content', { token: null, requestOrigin: 'https://attacker.example' });
equal(rejectedPublicOrigin.status, 403, 'Public browser reads also enforce the configured origin allowlist');

const publishResponse = await call('/api/content/submit', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ article, status: 'published', originalSlug: article.slug }),
});
equal(publishResponse.status, 200, 'Worker publishes an existing draft without a GitHub PR');
const publishBody = await publishResponse.json();
equal(publishBody.record.status, 'published', 'The Worker returns the published status');
equal(publishBody.contentUrl, `https://ebrahim-ead.github.io/ead/own-writing.html?slug=${article.slug}`, 'The Worker returns the public reader URL');
const versionListResponse = await call(`/api/content/versions?slug=${article.slug}`);
equal(versionListResponse.status, 200, 'Worker routes authenticated saved-content history');
const versionList = await versionListResponse.json();
equal(versionList.versions.length, 1, 'The Worker exposes the previous draft version after publishing');
equal(versionList.versions[0].status, 'draft', 'The version route preserves the prior draft state');
const versionDetailResponse = await call(`/api/content/versions?slug=${article.slug}&id=${versionList.versions[0].id}`);
equal(versionDetailResponse.status, 200, 'Worker serves the selected full history snapshot');
equal((await versionDetailResponse.json()).version.article.title, article.title, 'The Worker version route returns the prior article body');
const publishedStillExists = await call(`/api/public/content?slug=${article.slug}`, { token: null });
equal(publishedStillExists.status, 200, 'Published content remains available before the admin chooses to delete it');
const publicPublished = await call('/api/public/content', { token: null });
const publicListing = await publicPublished.json();
equal(publicListing.records.length, 1, 'The public listing exposes published D1 content');
equal(Object.hasOwn(publicListing.records[0], 'article'), false, 'The public listing omits full article bodies');
equal(publicListing.records[0].searchText.includes(article.title), true, 'The public listing includes a compact search field');
const publicArticle = await call(`/api/public/content?slug=${article.slug}`, { token: null });
equal((await publicArticle.json()).record.article.title, article.title, 'The public detail route returns the full published article');
const removedPublishedResponse = await call('/api/content/delete', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ slug: article.slug }),
});
equal(removedPublishedResponse.status, 200, 'Worker allows the admin to delete a previously published article');
const removedPublished = await removedPublishedResponse.json();
equal(removedPublished.status, 'published', 'Worker reports that published content was deleted');
equal(removedPublished.slug, article.slug, 'Worker identifies the deleted published slug');
const publicAfterPublishedDelete = await call(`/api/public/content?slug=${article.slug}`, { token: null });
equal(publicAfterPublishedDelete.status, 404, 'The public detail route stops serving an article after deletion');
const publicListingAfterDelete = await call('/api/public/content', { token: null });
equal((await publicListingAfterDelete.json()).records.length, 0, 'Deleted published content disappears from the public listing');

const missingSecret = await call('/api/auth', {}, { ...env, ADMIN_PASSWORD: '' });
equal(missingSecret.status, 503, 'Worker API fails closed when the admin password secret is missing');
const missingD1 = await call('/api/content/records', {}, { ...env, CONTENT_DB: undefined });
equal(missingD1.status, 503, 'Admin content reads fail clearly when CONTENT_DB is not bound');
const publicMissingD1 = await call('/api/public/content', { token: null }, { ...env, CONTENT_DB: undefined });
equal(publicMissingD1.status, 503, 'Public content reads fail safely when CONTENT_DB is not bound');

const assetResponse = await worker.fetch(new Request('https://ead-content-admin.www-mdrazu55555.workers.dev/admin/'), env);
equal(assetResponse.status, 200, 'Worker forwards non-API requests to static assets');
ok(assetRequests.includes('/admin/'), 'Worker preserves the requested asset path');
const rootResponse = await worker.fetch(new Request('https://ead-content-admin.www-mdrazu55555.workers.dev/'), env);
ok(rootResponse.status === 302 && new URL(rootResponse.headers.get('Location')).pathname === '/admin/', 'Worker root redirects to the hosted admin UI');

const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
ok(config.includes('main = "./cloudflare-admin/worker.mjs"'), 'Root Wrangler config uses the existing Worker entrypoint');
ok(config.includes('directory = "./cloudflare-admin/public"'), 'Root Wrangler config serves the existing admin UI assets');
ok(config.includes('ADMIN_ALLOWED_ORIGINS = "https://ebrahim-ead.github.io"'), 'Root Wrangler config allows the GitHub Pages site origin');
ok(config.includes('[previews.vars]'), 'Wrangler preview variables are declared explicitly');
ok(config.includes('ADMIN_ALLOWED_ORIGINS = "https://preview.ead.invalid"'), 'Worker previews use a non-production origin');
ok(config.includes('binding = "CONTENT_DB"'), 'The Worker declares the D1 content binding');
ok(config.includes('database_name = "eadd1"'), 'The D1 binding targets the user-selected EAD database');
ok(config.includes('database_id = "d63b188d-43d4-406f-9473-b0413217b2b3"'), 'The D1 binding uses the user-provided database ID');
ok(config.includes('migrations_dir = "cloudflare-admin/migrations"'), 'The Worker points at the EAD D1 migration directory');
const migration = readFileSync(new URL('../cloudflare-admin/migrations/0001_admin_content.sql', import.meta.url), 'utf8');
ok(migration.includes('CREATE TABLE IF NOT EXISTS admin_content'), 'The D1 schema migration creates the EAD content table');
ok(migration.includes('subtitle TEXT NOT NULL') && migration.includes('search_text TEXT NOT NULL'), 'The public feed can return compact card and search metadata');
ok(migration.includes("CHECK (status IN ('draft', 'published'))"), 'The D1 schema prevents unsupported publication states');
const activityMigration = readFileSync(new URL('../cloudflare-admin/migrations/0006_admin_activity_and_slug_aliases.sql', import.meta.url), 'utf8');
ok(activityMigration.includes('CREATE TABLE IF NOT EXISTS admin_content_slug_aliases'), 'Migration 0006 adds public URL aliases for old slugs');
ok(activityMigration.includes('CREATE TABLE IF NOT EXISTS admin_activity_log'), 'Migration 0006 adds an Admin activity log');
ok(activityMigration.includes('LIMIT 1000'), 'The audit log retains only its latest 1000 events');
ok(activityMigration.includes('entity_key TEXT NOT NULL') && !activityMigration.includes('article_json'), 'The audit log stores action identifiers rather than article bodies');

console.log(`Admin Worker: ${checks} checks passed.`);
