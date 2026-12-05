#!/usr/bin/env node
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const backupScript = path.join(root, 'tools/backup_d1.sh');
const checkScript = path.join(root, 'tools/check_d1_backups.sh');
const pruneScript = path.join(root, 'tools/prune_d1_backups.sh');
const verifyScript = path.join(root, 'tools/verify_d1_backup.mjs');
const expectedId = 'd63b188d-43d4-406f-9473-b0413217b2b3';
const migrationDir = path.join(root, 'cloudflare-admin/migrations');
const migrations = readdirSync(migrationDir).filter((name) => name.endsWith('.sql')).sort();
const sqlText = migrations.map((name) => readFileSync(path.join(migrationDir, name), 'utf8')).join('\n');
const temporaryRoot = mkdtempSync(path.join(tmpdir(), 'ead-d1-backup-test-'));
const fakeBin = path.join(temporaryRoot, 'bin');
const backupDir = path.join(temporaryRoot, 'private-backups');
mkdirSync(fakeBin, { mode: 0o700 });
mkdirSync(backupDir, { mode: 0o700 });
chmodSync(backupDir, 0o700);
const exportPath = path.join(temporaryRoot, 'mock-export.sql');
writeFileSync(exportPath, sqlText, { mode: 0o600 });

const fakeNpx = path.join(fakeBin, 'npx');
writeFileSync(fakeNpx, `#!/usr/bin/env bash
set -euo pipefail
if [[ "${'${MOCK_EXPORT_FAIL:-0}'}" == "1" ]]; then exit 37; fi
out=""
while (( $# )); do
  if [[ "$1" == "--output" ]]; then shift; out="$1"; fi
  shift
done
[[ -n "$out" ]]
cp "$MOCK_EXPORT_SQL" "$out"
`, { mode: 0o700 });
chmodSync(fakeNpx, 0o700);

const baseEnv = {
  ...process.env,
  PATH: `${fakeBin}:${process.env.PATH}`,
  EAD_D1_BACKUP_DIR: backupDir,
  MOCK_EXPORT_SQL: exportPath,
};
let checks = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  checks++;
}
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}
function run(command, args, env = baseEnv) {
  return spawnSync(command, args, { cwd: root, env, encoding: 'utf8' });
}
function writeBackupSet(filename, ageDays = 0, targetDir = backupDir) {
  const sqlPath = path.join(targetDir, filename);
  writeFileSync(sqlPath, sqlText, { mode: 0o600 });
  const digest = createHash('sha256').update(sqlText).digest('hex');
  writeFileSync(`${sqlPath}.sha256`, `${digest}  ${filename}\n`, { mode: 0o600 });
  const created = new Date(Date.now() - ageDays * 86400_000).toISOString();
  writeFileSync(`${sqlPath}.manifest.json`, JSON.stringify({
    database_name: 'eadd1', database_id: expectedId, backup_file: filename,
    sha256: digest, created_at: created,
  }) + '\n', { mode: 0o600 });
  return sqlPath;
}

try {
  const created = run('bash', [backupScript]);
  equal(created.status, 0, `Mocked backup export succeeds: ${created.stderr}`);
  const files = readdirSync(backupDir);
  equal(files.length, 3, 'A backup consists of SQL, checksum sidecar, and identity manifest');
  const sqlName = files.find((name) => name.endsWith('.sql'));
  ok(Boolean(sqlName), 'A non-empty SQL file is produced');
  const sqlPath = path.join(backupDir, sqlName);
  const manifest = JSON.parse(readFileSync(`${sqlPath}.manifest.json`, 'utf8'));
  equal(manifest.database_id, expectedId, 'The manifest records the expected EAD D1 UUID');
  equal(manifest.database_name, 'eadd1', 'The manifest records the expected D1 database name');
  equal(manifest.sha256, createHash('sha256').update(readFileSync(sqlPath)).digest('hex'), 'The manifest checksum matches the SQL dump');
  for (const filename of files) equal((readFileSync(path.join(backupDir, filename)), (await import('node:fs')).statSync(path.join(backupDir, filename)).mode & 0o777), 0o600, `${filename} is private to the owner`);

  const check = run('bash', [checkScript]);
  equal(check.status, 0, `Fresh backup passes checksum/identity/privacy checks: ${check.stderr}`);
  ok(check.stdout.includes('Verified 1 private D1 backup'), 'Backup check reports a verified private set without reading its contents');
  const rehearsal = run('node', ['--disable-warning=ExperimentalWarning', verifyScript, sqlPath]);
  equal(rehearsal.status, 0, `The dump restores into isolated in-memory SQLite: ${rehearsal.stderr}`);
  ok(rehearsal.stdout.includes('No remote D1 database was changed'), 'Restore rehearsal explicitly reports that it is local-only');

  const failedDir = path.join(temporaryRoot, 'failed-backups');
  const failedEnv = { ...baseEnv, EAD_D1_BACKUP_DIR: failedDir, MOCK_EXPORT_FAIL: '1' };
  const failedExport = run('bash', [backupScript], failedEnv);
  ok(failedExport.status !== 0, 'A failed remote-export command remains a failed backup operation');
  equal(readdirSync(failedDir).length, 0, 'A failed export leaves no partial SQL, checksum, or manifest');

  const wrongProject = path.join(temporaryRoot, 'wrong-d1-project');
  const wrongTools = path.join(wrongProject, 'tools');
  const wrongBackupDir = path.join(temporaryRoot, 'wrong-d1-backups');
  mkdirSync(wrongTools, { recursive: true, mode: 0o700 });
  writeFileSync(path.join(wrongTools, 'backup_d1.sh'), readFileSync(backupScript), { mode: 0o700 });
  writeFileSync(path.join(wrongProject, 'wrangler.toml'), `[[d1_databases]]
binding = "CONTENT_DB"
database_name = "eadd1"
database_id = "00000000-0000-0000-0000-000000000000"
`);
  const wrongTarget = run('bash', [path.join(wrongTools, 'backup_d1.sh')], { ...baseEnv, EAD_D1_BACKUP_DIR: wrongBackupDir });
  equal(wrongTarget.status, 2, 'The export refuses a project whose configured D1 identity is not the expected database');
  equal(existsSync(wrongBackupDir), false, 'A wrong-ID guard fails before creating a backup directory or contacting Wrangler');

  const staleName = `eadd1-${new Date(Date.now() - 120 * 86400_000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '').replace(/Z$/, 'Z')}-expired.sql`;
  const stalePath = writeBackupSet(staleName, 120);
  const staleCheckDir = path.join(temporaryRoot, 'stale-only-backups');
  mkdirSync(staleCheckDir, { mode: 0o700 });
  writeBackupSet(staleName, 120, staleCheckDir);
  const stale = run('bash', [checkScript], { ...baseEnv, EAD_D1_BACKUP_DIR: staleCheckDir, EAD_D1_BACKUP_MAX_AGE_DAYS: '7' });
  equal(stale.status, 1, 'The local checker warns when the newest verified backup exceeds the freshness window');
  ok(stale.stderr.includes('stale'), 'Staleness warning is explicit');
  const dryRun = run('bash', [pruneScript], { ...baseEnv, EAD_D1_BACKUP_RETENTION_DAYS: '90' });
  equal(dryRun.status, 0, 'Retention pruning defaults to a safe dry-run');
  ok(dryRun.stdout.includes('Would remove verified expired backup'), 'Dry-run identifies only the verified expired set');
  ok(readdirSync(backupDir).includes(path.basename(stalePath)), 'Dry-run never deletes backup data');
  const prune = run('bash', [pruneScript, '--apply'], { ...baseEnv, EAD_D1_BACKUP_RETENTION_DAYS: '90' });
  equal(prune.status, 0, `Explicit pruning removes verified expired files only: ${prune.stderr}`);
  ok(!readdirSync(backupDir).includes(path.basename(stalePath)), 'Explicit prune removes an expired verified backup set');
  ok(readdirSync(backupDir).includes(sqlName), 'Retention pruning preserves the fresh backup');

  const checksumCorrupt = run('bash', [checkScript]);
  equal(checksumCorrupt.status, 0, 'A valid fresh backup remains after pruning');
  writeFileSync(sqlPath, `${readFileSync(sqlPath, 'utf8')}\n-- corrupt\n`, { mode: 0o600 });
  const corrupt = run('bash', [checkScript]);
  equal(corrupt.status, 1, 'Checksum changes are detected before a backup is trusted');
  const refusedRestore = run('node', ['--disable-warning=ExperimentalWarning', verifyScript, sqlPath]);
  equal(refusedRestore.status, 1, 'The local restore rehearsal refuses a corrupted backup before SQL execution');
  ok(refusedRestore.stderr.includes('SHA-256'), 'Corrupted backup failure reports checksum validation, not any data content');
  console.log(`D1 local backup, checksum, retention, and restore rehearsal: ${checks} checks passed.`);
} finally {
  rmSync(temporaryRoot, { recursive: true, force: true });
}
