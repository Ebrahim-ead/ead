#!/usr/bin/env node
import assert from 'node:assert/strict';
import { FakeD1 } from './fake_d1.mjs';
import { validateArticle } from '../cloudflare-admin/functions/_shared/article.mjs';
import { listAdminContent, listAdminContentVersions, getAdminContentVersion, listPublishedContent, getPublishedContent, saveAdminContent } from '../cloudflare-admin/functions/_shared/content-store.mjs';
import { onRequestPost as deleteContentPost } from '../cloudflare-admin/functions/api/content/delete.js';
import { onRequestPost as submitPost } from '../cloudflare-admin/functions/api/content/submit.js';
import { onRequestGet as recordsGet } from '../cloudflare-admin/functions/api/content/records.js';
import { onRequestGet as versionsGet } from '../cloudflare-admin/functions/api/content/versions.js';
import { onRequestGet as healthGet } from '../cloudflare-admin/functions/api/content/health.js';
import { onRequestGet as activityGet } from '../cloudflare-admin/functions/api/content/activity.js';
import { onRequestGet as publicContentGet } from '../cloudflare-admin/functions/api/public/content.js';

const origin = 'https://ebrahim-ead.github.io';
const password = 'D1-Test-Password-20';
const db = new FakeD1();
const env = {
  ADMIN_PASSWORD: password,
  ADMIN_ALLOWED_ORIGINS: origin,
  CONTENT_DB: db,
  CONTENT_DB_EXPECTED_NAME: 'eadd1',
  CONTENT_DB_EXPECTED_ID: 'd63b188d-43d4-406f-9473-b0413217b2b3',
};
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

async function deleteContent(slug, { token = password, requestOrigin = origin, contentType = 'application/json', runtimeEnv = env, rawBody = null } = {}) {
  const headers = new Headers({ Origin: requestOrigin, 'Content-Type': contentType });
  if (token !== null) headers.set('X-Ead-Admin-Token', encodeURIComponent(token));
  const request = new Request('https://ead-content-admin.example.workers.dev/api/content/delete', {
    method: 'POST', headers, body: rawBody === null ? JSON.stringify({ slug }) : rawBody,
  });
  return deleteContentPost({ request, env: runtimeEnv, data: {} });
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
equal(draftResult.activityLogged, true, 'A successful content write records an audit event when migration 0006 exists');
equal(Object.hasOwn(draftResult, 'contentUrl'), false, 'Draft responses do not advertise a public reader URL');
equal((await listAdminContent(env)).length, 1, 'The authenticated content library reads D1 records');
equal((await listAdminContentVersions(env, fixture.slug)).length, 0, 'A newly created record has no fabricated previous revisions');
const healthResponse = await healthGet({ request: new Request('https://worker.example/api/content/health'), env, data: { adminIdentity: { email: 'admin' } } });
equal(healthResponse.status, 200, 'Authenticated schema-health requests return an actionable status');
const healthResult = await healthResponse.json();
equal(healthResult.status, 'ready', 'Fake D1 reports the complete migration schema');
equal(healthResult.schemaVersion, '0006', 'Schema health identifies the activity-and-alias migration');
equal(healthResult.expectedTableCount, 8, 'Schema health requires the complete content, history, alias, and audit schema');
equal(healthResult.database.identityStatus, 'configured', 'Schema health reports the expected Wrangler D1 name and UUID configuration');
equal(healthResult.backup.status, 'not_monitored', 'Schema health does not claim to verify local backup freshness');
const unauthorizedHealth = await healthGet({ request: new Request('https://worker.example/api/content/health'), env, data: {} });
equal(unauthorizedHealth.status, 401, 'Schema health does not disclose database structure without admin authentication');
const activityResponse = await activityGet({ request: new Request('https://worker.example/api/content/activity?limit=20'), env, data: { adminIdentity: { email: 'admin' } } });
equal(activityResponse.status, 200, 'The Admin activity API returns recent actions to an authenticated identity');
const activityResult = await activityResponse.json();
ok(activityResult.events.some((event) => event.action === 'content.created' && event.entityKey === fixture.slug), 'The audit log identifies the content action and slug without storing the article body');
equal(activityResult.events[0].actor, 'admin', 'The audit log uses the shared admin account label instead of claiming per-person identity');
const unauthorizedActivity = await activityGet({ request: new Request('https://worker.example/api/content/activity'), env, data: {} });
equal(unauthorizedActivity.status, 401, 'The activity log is not public');
const invalidActivityLimit = await activityGet({ request: new Request('https://worker.example/api/content/activity?limit=abc'), env, data: { adminIdentity: { email: 'admin' } } });
equal(invalidActivityLimit.status, 400, 'Activity-list limits are validated before querying D1');
const retentionDb = new FakeD1();
for (let index = 0; index < 1005; index++) {
  await retentionDb.prepare(`INSERT INTO admin_activity_log
    (action, entity_type, entity_key, actor, created_at) VALUES (?, ?, ?, 'admin', ?)`)
    .bind('content.updated', 'content', `event-${index}`, new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString())
    .run();
}
equal(retentionDb.activities.length, 1000, 'The D1 activity retention trigger keeps only the latest 1,000 audit events');
equal(retentionDb.activities[0].entity_key, 'event-1004', 'Activity retention preserves the newest event after pruning');
const missingAuditTriggerDb = new FakeD1();
missingAuditTriggerDb.schemaTriggers.delete('admin_activity_log_retain_latest_1000');
const missingAuditTriggerHealth = await healthGet({ request: new Request('https://worker.example/api/content/health'), env: { ...env, CONTENT_DB: missingAuditTriggerDb }, data: { adminIdentity: { email: 'admin' } } });
equal(missingAuditTriggerHealth.status, 200, 'Schema health can diagnose a missing activity-retention trigger');
equal((await missingAuditTriggerHealth.json()).missingTriggers.includes('admin_activity_log_retain_latest_1000'), true, 'Health reports the missing activity-retention guard by name');
const missingSchemaDb = new FakeD1();
missingSchemaDb.schemaTriggers.delete('admin_content_versions_after_update');
const missingSchemaHealth = await healthGet({ request: new Request('https://worker.example/api/content/health'), env: { ...env, CONTENT_DB: missingSchemaDb }, data: { adminIdentity: { email: 'admin' } } });
equal(missingSchemaHealth.status, 200, 'Schema health reports incomplete migrations without hiding the result behind a generic 500');
const missingSchemaResult = await missingSchemaHealth.json();
equal(missingSchemaResult.status, 'needs_migration', 'Schema health labels a missing trigger as a migration requirement');
equal(missingSchemaResult.missingTriggers[0], 'admin_content_versions_after_update', 'Schema health names the exact missing migration trigger');
const preMigrationDb = new FakeD1();
preMigrationDb.schemaTables.delete('admin_activity_log');
preMigrationDb.schemaTables.delete('admin_content_slug_aliases');
const preMigrationSave = await submit({ article: validateArticle({ ...fixture, slug: 'pre-0006-save' }), status: 'draft' }, { runtimeEnv: { ...env, CONTENT_DB: preMigrationDb } });
equal(preMigrationSave.status, 201, 'Existing Admin writes remain functional if migration 0006 has not been applied yet');
equal((await preMigrationSave.json()).activityLogged, false, 'The API clearly reports when an audit event could not be saved before migration 0006');
const unauthorizedVersions = await versionsGet({ request: new Request(`https://worker.example/api/content/versions?slug=${fixture.slug}`), env, data: {} });
equal(unauthorizedVersions.status, 401, 'Content version history requires authenticated admin identity');
equal((await listPublishedContent(env)).length, 0, 'Draft content never enters the public query');
const duplicateCreate = await submit({ article: validateArticle({ ...fixture, title: 'অন্য লেখা, একই slug' }), status: 'published' });
equal(duplicateCreate.status, 409, 'Creating new content cannot silently overwrite an existing D1 slug');
equal((await listAdminContent(env))[0].title, fixture.title, 'A slug collision leaves the original private draft unchanged');
const invalidArticle = await submit({ article: { ...fixture, title: '' }, status: 'published' });
equal(invalidArticle.status, 400, 'Invalid article fields are reported as client validation errors');
const reservedReaderSlug = await submit({ article: { ...fixture, slug: `reader-${'c'.repeat(32)}` }, status: 'published' });
equal(reservedReaderSlug.status, 400, 'Admin slugs cannot collide with the reserved opaque reader-submission URL format');
const draftPublic = await publicRead('');
equal(draftPublic.status, 200, 'Public listing remains available while drafts exist');
equal((await draftPublic.json()).records.length, 0, 'Anonymous public listing never exposes drafts');
const privateRecord = await publicRead(fixture.slug);
equal(privateRecord.status, 404, 'A draft cannot be fetched by its public slug');
const missingIdentity = await recordsGet({ request: new Request('https://worker.example/api/content/records'), env, data: {} });
equal(missingIdentity.status, 401, 'The admin records endpoint requires middleware identity');
const removeWithoutPassword = await deleteContent(fixture.slug, { token: null });
equal(removeWithoutPassword.status, 401, 'Draft deletion requires the admin password');
const removeBadOrigin = await deleteContent(fixture.slug, { requestOrigin: 'https://attacker.example' });
equal(removeBadOrigin.status, 403, 'Draft deletion rejects unlisted browser origins');
const removeBadType = await deleteContent(fixture.slug, { contentType: 'text/plain' });
equal(removeBadType.status, 415, 'Draft deletion requires JSON');
const removeBadJson = await deleteContent('', { rawBody: '{' });
equal(removeBadJson.status, 400, 'Malformed draft-deletion JSON is rejected');
const removeBadSlug = await deleteContent('../private');
equal(removeBadSlug.status, 400, 'Draft deletion validates the slug before querying D1');
const removeMissing = await deleteContent('missing-draft');
equal(removeMissing.status, 404, 'Draft deletion reports a stale or missing record');
const noDatabaseDelete = await deleteContent(fixture.slug, { runtimeEnv: { ...env, CONTENT_DB: undefined } });
equal(noDatabaseDelete.status, 503, 'Draft deletion fails safely when the D1 binding is unavailable');

const deletableDraft = validateArticle({ ...fixture, slug: 'draft-removal-test', title: 'মুছে ফেলার খসড়া' });
await saveAdminContent(env, { article: deletableDraft, status: 'draft' });
equal((await listAdminContent(env)).length, 2, 'A second unpublished draft appears in the admin library before removal');
const removedDraftResponse = await deleteContent(deletableDraft.slug);
equal(removedDraftResponse.status, 200, 'The authenticated admin can delete an unpublished draft');
const removedDraft = await removedDraftResponse.json();
equal(removedDraft.ok, true, 'Draft deletion confirms the successful action');
equal(removedDraft.status, 'draft', 'The delete response identifies a removed draft');
equal(removedDraft.slug, deletableDraft.slug, 'Draft deletion identifies the removed slug');
equal((await listAdminContent(env)).length, 1, 'Deleting a draft removes it from the admin library');
equal(await getPublishedContent(env, deletableDraft.slug), null, 'A deleted draft remains unavailable through the public reader');

const raceDb = new FakeD1();
const raceEnv = { ...env, CONTENT_DB: raceDb };
const raceSlug = 'delete-race-publish';
const raceArticle = validateArticle({ ...fixture, slug: raceSlug, title: 'একই সময়ে প্রকাশের পরীক্ষা' });
await saveAdminContent(raceEnv, { article: raceArticle, status: 'draft' });
const originalPrepare = raceDb.prepare.bind(raceDb);
raceDb.prepare = (sql) => {
  const statement = originalPrepare(sql);
  if (sql.replace(/\s+/g, ' ').trim().startsWith('SELECT slug, status, updated_at')) {
    const originalFirst = statement.first.bind(statement);
    statement.first = async () => {
      const selected = await originalFirst();
      const current = raceDb.rows.get(raceSlug);
      if (selected && current) {
        raceDb.rows.set(raceSlug, {
          ...current,
          status: 'published',
          updated_at: new Date(Date.parse(current.updated_at) + 1).toISOString(),
          published_at: new Date().toISOString(),
        });
      }
      return selected;
    };
  }
  return statement;
};
const staleDelete = await deleteContent(raceSlug, { runtimeEnv: raceEnv });
equal(staleDelete.status, 409, 'A concurrent publish prevents deletion from a stale draft snapshot');
equal(raceDb.rows.get(raceSlug).status, 'published', 'The race-safe delete leaves newly published content intact');
equal((await getPublishedContent(raceEnv, raceSlug)).slug, raceSlug, 'The raced publication remains publicly readable');

const publishedResponse = await submit({ article: fixture, status: 'published', originalSlug: fixture.slug });
equal(publishedResponse.status, 200, 'Publishing an existing draft updates its D1 record');
const publishedResult = await publishedResponse.json();
equal(publishedResult.record.status, 'published', 'The publish action sets published status');
const initialHistory = await listAdminContentVersions(env, fixture.slug);
equal(initialHistory.length, 1, 'Publishing an existing draft snapshots its previous saved revision');
equal(initialHistory[0].title, fixture.title, 'The first history item retains the original draft title');
equal(initialHistory[0].status, 'draft', 'The first history item retains the original draft state');
const historyDetail = await getAdminContentVersion(env, fixture.slug, initialHistory[0].id);
equal(historyDetail.article.introduction, fixture.introduction, 'A saved version can be read back with its complete article JSON');
const historyListResponse = await versionsGet({ request: new Request(`https://worker.example/api/content/versions?slug=${fixture.slug}`), env, data: { adminIdentity: { email: 'admin' } } });
equal(historyListResponse.status, 200, 'The authenticated version-list route returns saved history');
const versionReadResponse = await versionsGet({ request: new Request(`https://worker.example/api/content/versions?slug=${fixture.slug}&id=${initialHistory[0].id}`), env, data: { adminIdentity: { email: 'admin' } } });
equal(versionReadResponse.status, 200, 'The authenticated version-read route returns full snapshots');
equal((await versionReadResponse.json()).version.article.title, fixture.title, 'The version-read route returns the retained article');
const invalidVersionId = await versionsGet({ request: new Request(`https://worker.example/api/content/versions?slug=${fixture.slug}&id=bad`), env, data: { adminIdentity: { email: 'admin' } } });
equal(invalidVersionId.status, 400, 'Version reads reject malformed IDs');
equal(publishedResult.message, 'প্রকাশিত হয়েছে—প্রবন্ধটি প্রবন্ধ সংকলনের নিয়মিত তালিকায় যুক্ত হয়েছে।', 'Admin articles announce their regular article-collection placement');
equal(publishedResult.contentUrl, `${origin}/ead/own-writing.html?slug=${fixture.slug}`, 'The returned public URL points to the GitHub Pages reader route');
equal((await getPublishedContent(env, fixture.slug)).slug, fixture.slug, 'Published content remains available until the admin explicitly deletes it');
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
const updated = await saveAdminContent(env, { article: revised, status: 'published', originalSlug: fixture.slug, originalUpdatedAt: publishedResult.record.updatedAt });
equal(updated.created, false, 'An edit updates the existing D1 record');
equal(updated.record.publishedAt, originalPublishedAt, 'Editing published content preserves its original publication date');
equal((await listAdminContentVersions(env, fixture.slug)).length, 2, 'A subsequent edit retains each prior saved snapshot');
const staleEdit = await submit({
  article: validateArticle({ ...revised, title: 'পুরোনো সংস্করণ দিয়ে overwrite চেষ্টা' }),
  status: 'published',
  originalSlug: fixture.slug,
  originalUpdatedAt: '2000-01-01T00:00:00.000Z',
});
equal(staleEdit.status, 409, 'The API rejects an edit based on an older saved timestamp');
ok((await staleEdit.json()).error.includes('অন্য পরিবর্তনে'), 'Stale-edit conflicts explain that another saved version exists');

const renamedArticle = validateArticle({ ...revised, slug: 'direct-publish-renamed' });
const renamed = await saveAdminContent(env, { article: renamedArticle, status: 'published', originalSlug: fixture.slug, originalUpdatedAt: updated.record.updatedAt });
equal(renamed.created, false, 'Changing the slug renames the record instead of duplicating it');
equal((await getPublishedContent(env, fixture.slug)).slug, renamedArticle.slug, 'The previous public URL resolves through its slug alias after rename');
equal((await getPublishedContent(env, renamedArticle.slug)).slug, renamedArticle.slug, 'The new slug resolves after rename');
equal(db.aliases.get(fixture.slug).target_slug, renamedArticle.slug, 'A slug rename records the old URL as an alias to the current slug');
equal(db.rows.size, 1, 'A rename leaves no orphaned duplicate row');
const renamedAgainArticle = validateArticle({ ...renamedArticle, slug: 'direct-publish-renamed-again' });
const renamedAgain = await saveAdminContent(env, { article: renamedAgainArticle, status: 'published', originalSlug: renamedArticle.slug, originalUpdatedAt: renamed.record.updatedAt });
equal(renamedAgain.record.slug, renamedAgainArticle.slug, 'A second slug rename updates the current record');
equal((await getPublishedContent(env, fixture.slug)).slug, renamedAgainArticle.slug, 'Earlier aliases follow a later slug rename without a redirect chain');
equal((await getPublishedContent(env, renamedArticle.slug)).slug, renamedAgainArticle.slug, 'The most recent old URL also resolves to the final slug');
equal(db.aliases.get(fixture.slug).target_slug, renamedAgainArticle.slug, 'Alias targets are rewritten atomically when content is renamed again');
await assert.rejects(
  saveAdminContent(env, { article: validateArticle({ ...renamedAgainArticle, slug: fixture.slug }), status: 'published', originalSlug: renamedAgainArticle.slug }),
  (error) => error.status === 409,
  'An old alias URL cannot be silently reused as a different content slug',
);

const second = validateArticle({ ...fixture, slug: 'direct-publish-other', title: 'অন্য লেখা' });
await saveAdminContent(env, { article: second, status: 'published' });
await assert.rejects(
  saveAdminContent(env, { article: validateArticle({ ...renamedAgainArticle, slug: second.slug }), status: 'published', originalSlug: renamedAgainArticle.slug }),
  (error) => error.status === 409,
  'A slug collision is rejected without overwriting another article',
);
equal((await getPublishedContent(env, second.slug)).title, second.title, 'Slug collision leaves existing content intact');

await saveAdminContent(env, { article: renamedAgainArticle, status: 'draft', originalSlug: renamedAgainArticle.slug, originalUpdatedAt: renamedAgain.record.updatedAt });
equal(await getPublishedContent(env, renamedAgainArticle.slug), null, 'Unpublishing a record removes it from public reads');
equal(await getPublishedContent(env, fixture.slug), null, 'An old slug alias never exposes an unpublished record');
equal((await listPublishedContent(env)).length, 1, 'Only the other published record remains public');
const removeAliasedDraft = await deleteContent(renamedAgainArticle.slug);
equal(removeAliasedDraft.status, 200, 'Deleting a renamed draft succeeds');
equal(db.aliases.size, 0, 'Deleting content removes all aliases that point to or shadow its current slug');
equal(await getPublishedContent(env, fixture.slug), null, 'Deleted content leaves no dangling old URL alias');
const removedPublishedResponse = await deleteContent(second.slug);
equal(removedPublishedResponse.status, 200, 'The admin can permanently delete content after it has been published');
const removedPublished = await removedPublishedResponse.json();
equal(removedPublished.status, 'published', 'The delete response identifies the removed record as published');
equal(removedPublished.message, 'প্রকাশিত কনটেন্টটি সাইট থেকে সরিয়ে স্থায়ীভাবে মুছে ফেলা হয়েছে।', 'Deleting published content confirms that it was removed from the public site');
equal(await getPublishedContent(env, second.slug), null, 'Deleted published content no longer resolves through public detail');
equal((await publicRead(second.slug)).status, 404, 'The public API returns 404 after an admin deletes published content');
equal((await listPublishedContent(env)).length, 0, 'Deleted published content disappears from public listings');
equal((await listAdminContent(env)).some((record) => record.slug === second.slug), false, 'Deleted published content disappears from the Admin library');
const publishedPage = validateArticle({ ...fixture, kind: 'page', slug: 'published-page-to-delete', title: 'প্রকাশিত সাধারণ পৃষ্ঠা' });
await saveAdminContent(env, { article: publishedPage, status: 'published' });
const removedPublishedPageResponse = await deleteContent(publishedPage.slug);
equal(removedPublishedPageResponse.status, 200, 'Published general pages can also be deleted');
equal((await removedPublishedPageResponse.json()).status, 'published', 'The page deletion reports its published state');
equal(await getPublishedContent(env, publishedPage.slug), null, 'A deleted published page is no longer publicly addressable');
const invalidStatus = await submit({ article: fixture, status: 'pending' });
equal(invalidStatus.status, 400, 'Unsupported content status is rejected');
const missingDatabase = await submit({ article: fixture, status: 'published' }, { runtimeEnv: { ...env, CONTENT_DB: undefined } });
equal(missingDatabase.status, 503, 'The API fails closed with an actionable error when the D1 binding is missing');
const publicMissingDb = await publicRead('', { ...env, CONTENT_DB: undefined });
equal(publicMissingDb.status, 503, 'Public reads fail safely when D1 is not bound');

console.log(`Admin D1 direct publish: ${checks} checks passed.`);
