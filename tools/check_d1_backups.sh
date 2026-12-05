#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG="$ROOT/wrangler.toml"
EXPECTED_ID="d63b188d-43d4-406f-9473-b0413217b2b3"
BACKUP_DIR="${EAD_D1_BACKUP_DIR:-$ROOT/.private-d1-backups}"
MAX_AGE_DAYS="${EAD_D1_BACKUP_MAX_AGE_DAYS:-7}"

if ! [[ "$MAX_AGE_DAYS" =~ ^[1-9][0-9]{0,3}$ ]] || (( MAX_AGE_DAYS > 3650 )); then
  echo "EAD_D1_BACKUP_MAX_AGE_DAYS must be an integer from 1 through 3650." >&2
  exit 2
fi

if ! python3 - "$CONFIG" "$EXPECTED_ID" <<'PY'
import sys
import tomllib

with open(sys.argv[1], "rb") as config_file:
    config = tomllib.load(config_file)
expected_id = sys.argv[2]
if not any(
    database.get("binding") == "CONTENT_DB"
    and database.get("database_name") == "eadd1"
    and database.get("database_id") == expected_id
    for database in config.get("d1_databases", [])
):
    sys.exit(1)
PY
then
  echo "Refusing to verify: root wrangler.toml does not bind CONTENT_DB to the expected eadd1 database ID." >&2
  exit 2
fi

if [[ ! -d "$BACKUP_DIR" ]]; then
  echo "No private D1 backup directory found: $BACKUP_DIR" >&2
  exit 2
fi
if [[ -L "$BACKUP_DIR" ]]; then
  echo "Refusing to verify a symlinked D1 backup directory." >&2
  exit 2
fi
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd)"

check_mode() {
  local path="$1" mode
  mode="$(stat -c '%a' "$path")"
  if (( (8#$mode & 077) != 0 )); then
    echo "Unsafe permissions on $path (mode $mode; group/other access must be disabled)." >&2
    return 1
  fi
}

check_mode "$BACKUP_DIR"

shopt -s nullglob
backups=("$BACKUP_DIR"/eadd1-*.sql)
if (( ${#backups[@]} == 0 )); then
  echo "No eadd1 SQL backups found in $BACKUP_DIR." >&2
  exit 2
fi

now_epoch="$(date -u +%s)"
newest_epoch=0
verified=0
for sql in "${backups[@]}"; do
  if [[ -L "$sql" || ! -s "$sql" ]]; then
    echo "Backup is a symlink or empty file: $sql" >&2
    exit 1
  fi
  checksum="$sql.sha256"
  manifest="$sql.manifest.json"
  if [[ ! -f "$checksum" || -L "$checksum" || ! -f "$manifest" || -L "$manifest" ]]; then
    echo "Backup is missing a regular SHA-256 sidecar or identity manifest: $(basename "$sql")" >&2
    exit 1
  fi
  check_mode "$sql"
  check_mode "$checksum"
  check_mode "$manifest"

  actual_hash="$(sha256sum -- "$sql" | awk '{print $1}')"
  expected_sidecar="${actual_hash}  $(basename "$sql")"
  if [[ "$(cat -- "$checksum")" != "$expected_sidecar" ]]; then
    echo "Checksum sidecar does not match backup: $(basename "$sql")" >&2
    exit 1
  fi
  backup_epoch="$(python3 - "$manifest" "$EXPECTED_ID" "$(basename "$sql")" "$actual_hash" <<'PY'
import datetime as dt
import json
import sys

path, expected_id, filename, expected_hash = sys.argv[1:]
try:
    with open(path, encoding="utf-8") as source:
        data = json.load(source)
    if data.get("database_name") != "eadd1" or data.get("database_id") != expected_id:
        raise ValueError("database identity mismatch")
    if data.get("backup_file") != filename or data.get("sha256") != expected_hash:
        raise ValueError("manifest does not match SQL backup/checksum")
    created_at = dt.datetime.fromisoformat(data.get("created_at", "").replace("Z", "+00:00"))
    if created_at.tzinfo is None:
        raise ValueError("backup timestamp has no timezone")
    print(int(created_at.timestamp()))
except (OSError, ValueError, TypeError, json.JSONDecodeError) as error:
    print(f"Invalid D1 backup manifest: {error}", file=sys.stderr)
    sys.exit(1)
PY
)" || {
    echo "Could not validate backup manifest: $(basename "$manifest")" >&2
    exit 1
  }
  if (( backup_epoch > now_epoch + 300 )); then
    echo "Backup manifest timestamp is in the future: $(basename "$manifest")" >&2
    exit 1
  fi
  (( backup_epoch > newest_epoch )) && newest_epoch="$backup_epoch"
  (( verified += 1 ))
done

age_seconds=$(( now_epoch - newest_epoch ))
max_age_seconds=$(( MAX_AGE_DAYS * 86400 ))
if (( age_seconds > max_age_seconds )); then
  age_days=$(( age_seconds / 86400 ))
  echo "Latest verified D1 backup is stale (${age_days} days; maximum ${MAX_AGE_DAYS}). Run tools/backup_d1.sh after confirming production database identity." >&2
  exit 1
fi

printf 'Verified %s private D1 backup(s): checksums, manifests, database ID, and file permissions are valid.\n' "$verified"
printf 'Newest backup age: %s day(s) (maximum %s). Local-only checks cannot prove that an off-device copy exists.\n' "$(( age_seconds / 86400 ))" "$MAX_AGE_DAYS"
