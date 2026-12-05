#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const EXPECTED_DATABASE_NAME = 'eadd1';
const EXPECTED_DATABASE_ID = 'd63b188d-43d4-406f-9473-b0413217b2b3';
const MAX_BACKUP_BYTES = 200 * 1024 * 1024;
const REQUIRED_TABLES = [
  'admin_content', 'article_comments', 'reader_questions', 'reader_submissions',
  'site_suggestions', 'admin_content_versions', 'admin_content_slug_aliases', 'admin_activity_log',
];
const REQUIRED_TRIGGERS = [
  'admin_content_versions_after_update',
  'admin_content_versions_after_delete',
  'admin_activity_log_retain_latest_1000',
];

function fail(message) {
  throw new Error(message);
}

function assertPrivateMode(filePath, { directory = false } = {}) {
  const mode = statSync(filePath).mode & 0o777;
  const allowed = directory ? 0o700 : 0o600;
  if ((mode & 0o077) !== 0 || (mode & allowed) !== allowed) {
    fail(`Backup permissions are not private enough: ${filePath}`);
  }
}

function verifyBackup(backupPath) {
  if (!backupPath || !backupPath.endsWith('.sql')) fail('Usage: node tools/verify_d1_backup.mjs <backup.sql>');
  const absolutePath = path.resolve(backupPath);
  const filename = path.basename(absolutePath);
  const parent = path.dirname(absolutePath);
  const checksumPath = `${absolutePath}.sha256`;
  const manifestPath = `${absolutePath}.manifest.json`;
  const sqlStat = statSync(absolutePath);
  if (!sqlStat.isFile() || sqlStat.size === 0 || sqlStat.size > MAX_BACKUP_BYTES) fail('Backup must be a non-empty regular SQL file under 200 MiB.');
  assertPrivateMode(parent, { directory: true });
  assertPrivateMode(absolutePath);
  assertPrivateMode(checksumPath);
  assertPrivateMode(manifestPath);

  const sqlBytes = readFileSync(absolutePath);
  const digest = createHash('sha256').update(sqlBytes).digest('hex');
  const sidecar = readFileSync(checksumPath, 'utf8');
  if (sidecar !== `${digest}  ${filename}\n`) fail('SHA-256 sidecar does not match the SQL backup.');
  let manifest;
  try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); }
  catch { fail('Backup identity manifest is missing or invalid JSON.'); }
  if (manifest.database_name !== EXPECTED_DATABASE_NAME || manifest.database_id !== EXPECTED_DATABASE_ID
    || manifest.backup_file !== filename || manifest.sha256 !== digest
    || !Number.isFinite(Date.parse(manifest.created_at || ''))) {
    fail('Backup manifest does not match the expected eadd1 database, filename, checksum, or timestamp.');
  }

  const sql = sqlBytes.toString('utf8');
  if (sql.includes('\u0000')) fail('Backup SQL contains a NUL byte.');
  if (/\b(?:ATTACH|DETACH)\s+(?:DATABASE\s+)?/i.test(sql)
    || /\bCREATE\s+VIRTUAL\s+TABLE\b/i.test(sql)
    || /\bPRAGMA\s+(?:load_extension|writable_schema|temp_store_directory)\b/i.test(sql)) {
    fail('Backup SQL contains a database attachment, virtual table, or unsafe PRAGMA; refusing local restore rehearsal.');
  }
  const pragmas = [...sql.matchAll(/\bPRAGMA\s+([A-Za-z_][A-Za-z0-9_]*)/gi)].map((match) => match[1].toLowerCase());
  if (pragmas.some((pragma) => !['foreign_keys', 'defer_foreign_keys', 'legacy_alter_table'].includes(pragma))) {
    fail('Backup SQL uses a PRAGMA outside the safe restore allowlist.');
  }

  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA trusted_schema = OFF;');
    db.exec(sql);
    const integrity = db.prepare('PRAGMA integrity_check').get();
    if (integrity?.integrity_check !== 'ok') fail('Local in-memory SQLite integrity_check did not return ok.');
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
    const triggers = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all().map((row) => row.name));
    const missingTables = REQUIRED_TABLES.filter((name) => !tables.has(name));
    const missingTriggers = REQUIRED_TRIGGERS.filter((name) => !triggers.has(name));
    if (missingTables.length || missingTriggers.length) {
      fail(`Restored schema is incomplete; missing tables: ${missingTables.join(', ') || 'none'}; missing triggers: ${missingTriggers.join(', ') || 'none'}.`);
    }
    const violations = db.prepare('PRAGMA foreign_key_check').all();
    if (violations.length) fail(`Restored schema has ${violations.length} foreign-key violation(s).`);
    return { bytes: sqlBytes.length, tables: tables.size, triggers: triggers.size, databaseId: manifest.database_id };
  } finally {
    db.close();
  }
}

try {
  assert(process.argv.length === 3, 'Usage: node tools/verify_d1_backup.mjs <backup.sql>');
  const result = verifyBackup(process.argv[2]);
  console.log(`Local D1 restore rehearsal passed: ${result.tables} tables, ${result.triggers} triggers, ${result.bytes} bytes.`);
  console.log(`Verified backup identity: ${result.databaseId}. No remote D1 database was changed.`);
} catch (error) {
  console.error(error.message || 'D1 backup verification failed.');
  process.exitCode = 1;
}
