#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { validateArticle } from '../cloudflare-admin/functions/_shared/article.mjs';
import { deleteAdminContent, getPublishedContent, saveAdminContent } from '../cloudflare-admin/functions/_shared/content-store.mjs';

class SQLiteStatement {
  constructor(database, sql) {
    this.database = database;
    this.sql = sql;
    this.values = [];
  }
  bind(...values) { this.values = values; return this; }
  async first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  async all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  async run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { success: true, meta: { changes: Number(result.changes) } };
  }
}

class SQLiteD1 {
  constructor(database) { this.database = database; }
  prepare(sql) { return new SQLiteStatement(this.database, sql); }
  async batch(statements) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      this.database.exec('COMMIT');
      return results;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }
}

const root = new URL('../cloudflare-admin/migrations/', import.meta.url);
const database = new DatabaseSync(':memory:');
const d1 = new SQLiteD1(database);
const env = { CONTENT_DB: d1 };
let checks = 0;
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}
function check(value, message) {
  assert.ok(value, message);
  checks++;
}
async function rejects(promise, validation, message) {
  await assert.rejects(promise, validation, message);
  checks++;
}
function article(slug, title = slug) {
  return validateArticle({
    kind: 'article', slug, title, category: 'দর্শন', subtitle: '',
    excerpt: `${title} সম্পর্কে সংক্ষিপ্ত পরিচিতি।`, introduction: 'পরীক্ষার ভূমিকা।',
    sections: [{ heading: 'পরীক্ষা', body: 'পরীক্ষার লেখা।' }], conclusion: '', references: [],
  });
}

try {
  for (const migration of [
    '0001_admin_content.sql', '0002_reader_feedback.sql', '0003_reader_submissions.sql',
    '0004_private_suggestions.sql', '0005_admin_content_versions.sql',
    '0006_admin_activity_and_slug_aliases.sql',
  ]) database.exec(readFileSync(new URL(migration, root), 'utf8'));

  const initial = await saveAdminContent(env, { article: article('legacy-public-url', 'প্রকাশিত পুরোনো লেখা'), status: 'published' });
  const firstRename = await saveAdminContent(env, {
    article: article('new-public-url', 'প্রথম rename'), status: 'published',
    originalSlug: initial.record.slug, originalUpdatedAt: initial.record.updatedAt,
  });
  equal((await getPublishedContent(env, 'legacy-public-url')).slug, 'new-public-url', 'The actual SQLite alias table resolves the first old public URL');
  equal(firstRename.record.publishedAt, initial.record.publishedAt, 'Renaming preserves the original publication timestamp');

  const secondRename = await saveAdminContent(env, {
    article: article('canonical-public-url', 'চূড়ান্ত canonical লেখা'), status: 'published',
    originalSlug: firstRename.record.slug, originalUpdatedAt: firstRename.record.updatedAt,
  });
  const aliases = database.prepare('SELECT alias_slug, target_slug FROM admin_content_slug_aliases ORDER BY alias_slug').all();
  equal(aliases.length, 2, 'Repeated rename preserves both previous public slugs');
  check(aliases.every((alias) => alias.target_slug === 'canonical-public-url'), 'Repeated rename retargets aliases directly without redirect chains');
  equal((await getPublishedContent(env, 'legacy-public-url')).slug, 'canonical-public-url', 'The first old URL reaches the latest published record');
  equal((await getPublishedContent(env, 'new-public-url')).slug, 'canonical-public-url', 'The immediately previous URL reaches the latest published record');
  equal(secondRename.record.publishedAt, initial.record.publishedAt, 'A second rename still preserves the first publication timestamp');

  await rejects(
    saveAdminContent(env, { article: article('legacy-public-url', 'ভিন্ন লেখা'), status: 'published' }),
    (error) => error.status === 409,
    'An alias URL cannot be reused as a new record slug',
  );
  const other = await saveAdminContent(env, { article: article('occupied-public-url'), status: 'published' });
  await rejects(
    saveAdminContent(env, {
      article: article(other.record.slug, 'collision'), status: 'published',
      originalSlug: secondRename.record.slug, originalUpdatedAt: secondRename.record.updatedAt,
    }),
    (error) => error.status === 409,
    'A rename collision with a current record is rejected by SQLite constraints',
  );
  equal((await getPublishedContent(env, 'canonical-public-url')).slug, 'canonical-public-url', 'A rejected rename collision leaves the original row intact');
  equal((await getPublishedContent(env, 'occupied-public-url')).slug, 'occupied-public-url', 'A rejected rename collision leaves the other row intact');

  const draft = await saveAdminContent(env, {
    article: article('canonical-public-url', 'unpublished'), status: 'draft',
    originalSlug: 'canonical-public-url', originalUpdatedAt: secondRename.record.updatedAt,
  });
  equal(await getPublishedContent(env, 'legacy-public-url'), null, 'Old aliases never expose an unpublished record');
  const republished = await saveAdminContent(env, {
    article: article('canonical-public-url', 'republished'), status: 'published',
    originalSlug: draft.record.slug, originalUpdatedAt: draft.record.updatedAt,
  });
  equal((await getPublishedContent(env, 'legacy-public-url')).slug, 'canonical-public-url', 'The alias works again only after the same record is republished');
  check(Date.parse(republished.record.publishedAt) > Date.parse(initial.record.publishedAt), 'Republishing assigns a fresh publication timestamp after the prior unpublish');
  await deleteAdminContent(env, 'canonical-public-url');
  equal((await getPublishedContent(env, 'legacy-public-url')), null, 'Deleting the current record makes every old public URL unavailable');
  equal(database.prepare('SELECT count(*) AS count FROM admin_content_slug_aliases').get().count, 0, 'Deleting a record removes inbound aliases from the real SQLite table');

  const atomicDb = new DatabaseSync(':memory:');
  try {
    for (const migration of ['0001_admin_content.sql', '0005_admin_content_versions.sql', '0006_admin_activity_and_slug_aliases.sql']) {
      atomicDb.exec(readFileSync(new URL(migration, root), 'utf8'));
    }
    const atomicD1 = new SQLiteD1(atomicDb);
    const atomicEnv = { CONTENT_DB: atomicD1 };
    const row = await saveAdminContent(atomicEnv, { article: article('atomic-old-slug'), status: 'published' });
    atomicDb.prepare(`INSERT INTO admin_content_slug_aliases (alias_slug, target_slug, created_at)
      VALUES ('atomic-old-slug', 'deliberately-corrupt-target', '2026-10-31T00:00:00.000Z')`).run();
    await rejects(
      saveAdminContent(atomicEnv, {
        article: article('atomic-new-slug'), status: 'published',
        originalSlug: row.record.slug, originalUpdatedAt: row.record.updatedAt,
      }),
      (error) => error.status === 409,
      'A conflicting old alias causes the whole rename transaction to roll back',
    );
    equal(atomicDb.prepare('SELECT slug FROM admin_content').get().slug, 'atomic-old-slug', 'SQLite rollback keeps the content on its old slug after alias insertion conflicts');
    equal(atomicDb.prepare('SELECT target_slug FROM admin_content_slug_aliases WHERE alias_slug = ?').get('atomic-old-slug').target_slug, 'deliberately-corrupt-target', 'SQLite rollback leaves the pre-existing alias untouched');
  } finally {
    atomicDb.close();
  }

  console.log(`Admin D1 slug aliases (real SQLite transactions): ${checks} checks passed.`);
} finally {
  database.close();
}
