#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('../cloudflare-admin/migrations/', import.meta.url);
const db = new DatabaseSync(':memory:');
let checks = 0;
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}
function ok(value, message) {
  assert.ok(value, message);
  checks++;
}

try {
  db.exec(readFileSync(new URL('0001_admin_content.sql', root), 'utf8'));
  db.exec(readFileSync(new URL('0005_admin_content_versions.sql', root), 'utf8'));
  db.exec(readFileSync(new URL('0006_admin_activity_and_slug_aliases.sql', root), 'utf8'));
  const article = (slug, title, body = title) => JSON.stringify({
    kind: 'article', slug, title, category: 'দর্শন', subtitle: '', excerpt: title,
    introduction: body, sections: [{ heading: 'অধ্যায়', body }], conclusion: '', references: [],
  });
  const insert = db.prepare(`INSERT INTO admin_content
    (slug, kind, title, category, subtitle, excerpt, search_text, article_json, status, created_at, updated_at, published_at)
    VALUES (?, 'article', ?, 'দর্শন', '', ?, ?, ?, ?, ?, ?, ?)`);
  const update = db.prepare(`UPDATE admin_content
    SET slug = ?, title = ?, article_json = ?, status = ?, updated_at = ?, published_at = ?
    WHERE slug = ?`);
  const versionsFor = (slug) => db.prepare(`SELECT id, slug, kind, title, status, article_json, created_at, published_at
    FROM admin_content_versions WHERE slug = ? ORDER BY created_at DESC, id DESC`).all(slug);
  const firstSaved = '2026-01-01T00:00:00.000Z';
  insert.run('history-story', 'প্রথম সংস্করণ', 'প্রথম সংস্করণ', 'প্রথম সংস্করণ', article('history-story', 'প্রথম সংস্করণ'), 'draft', firstSaved, firstSaved, null);
  equal(versionsFor('history-story').length, 0, 'A newly created record does not create a fake previous version');

  const secondSaved = '2026-01-02T00:00:00.000Z';
  update.run('history-story', 'দ্বিতীয় সংস্করণ', article('history-story', 'দ্বিতীয় সংস্করণ'), 'published', secondSaved, secondSaved, 'history-story');
  let history = versionsFor('history-story');
  equal(history.length, 1, 'A content update stores the previous snapshot');
  equal(history[0].title, 'প্রথম সংস্করণ', 'History retains the previous title');
  equal(history[0].status, 'draft', 'History retains the previous publication state');
  equal(history[0].created_at, firstSaved, 'History timestamp matches the previous saved revision');
  equal(JSON.parse(history[0].article_json).introduction, 'প্রথম সংস্করণ', 'History retains the previous full article JSON');

  db.prepare('UPDATE admin_content SET updated_at = ? WHERE slug = ?').run('2026-01-02T12:00:00.000Z', 'history-story');
  equal(versionsFor('history-story').length, 1, 'A timestamp-only update does not create a duplicate version');

  let priorTimestamp = '2026-01-03T00:00:00.000Z';
  for (let index = 0; index < 24; index++) {
    const current = db.prepare('SELECT slug, title, article_json, status, updated_at, published_at FROM admin_content WHERE slug = ?')
      .get('history-story');
    const nextTimestamp = new Date(Date.parse(priorTimestamp) + 60_000).toISOString();
    update.run('history-story', `সংস্করণ ${index + 3}`, article('history-story', `সংস্করণ ${index + 3}`), index % 2 ? 'draft' : 'published', nextTimestamp,
      index % 2 ? null : nextTimestamp, current.slug);
    priorTimestamp = nextTimestamp;
  }
  history = versionsFor('history-story');
  equal(history.length, 20, 'The update trigger retains at most 20 revisions per slug');
  ok(history[0].created_at >= history.at(-1).created_at, 'History is sorted newest-first by saved timestamp');
  ok(history.every((version) => version.slug === 'history-story'), 'Every retained version remains scoped to its active slug');

  const beforeRename = db.prepare('SELECT slug, title, article_json, status, updated_at, published_at FROM admin_content WHERE slug = ?')
    .get('history-story');
  const renameAt = new Date(Date.parse(priorTimestamp) + 60_000).toISOString();
  update.run('history-renamed', beforeRename.title, article('history-renamed', beforeRename.title), beforeRename.status, renameAt, beforeRename.published_at, 'history-story');
  equal(versionsFor('history-story').length, 0, 'A rename removes the obsolete history key');
  const renamedHistory = versionsFor('history-renamed');
  equal(renamedHistory.length, 20, 'A rename carries the bounded history to the new slug');
  ok(renamedHistory.some((version) => JSON.parse(version.article_json).slug === 'history-story'), 'Renamed history retains the original article payload for rollback');

  db.prepare('DELETE FROM admin_content WHERE slug = ?').run('history-renamed');
  equal(versionsFor('history-renamed').length, 0, 'Deleting a content record removes its retained versions');
  equal(db.prepare("SELECT count(*) AS count FROM sqlite_master WHERE type = 'trigger' AND name IN ('admin_content_versions_after_update', 'admin_content_versions_after_delete')").get().count, 2, 'Both version-history triggers are installed by migration 0005');
  const logInsert = db.prepare(`INSERT INTO admin_activity_log (action, entity_type, entity_key, created_at)
    VALUES ('content.updated', 'content', ?, ?)`);
  for (let index = 0; index < 1005; index++) {
    logInsert.run(`event-${index}`, new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString());
  }
  equal(db.prepare('SELECT count(*) AS count FROM admin_activity_log').get().count, 1000, 'Migration 0006 retains no more than 1,000 admin activity events');
  equal(db.prepare('SELECT entity_key FROM admin_activity_log ORDER BY created_at DESC, id DESC LIMIT 1').get().entity_key, 'event-1004', 'The audit retention trigger keeps the most recent event');
  equal(db.prepare("SELECT count(*) AS count FROM sqlite_master WHERE type = 'trigger' AND name = 'admin_activity_log_retain_latest_1000'").get().count, 1, 'Migration 0006 installs its bounded-retention trigger');
  console.log(`Admin content version and activity migrations: ${checks} checks passed.`);
} finally {
  db.close();
}
