#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG="$ROOT/wrangler.toml"
EXPECTED_ID="d63b188d-43d4-406f-9473-b0413217b2b3"
BACKUP_DIR="${EAD_D1_BACKUP_DIR:-$ROOT/.private-d1-backups}"
RETENTION_DAYS="${EAD_D1_BACKUP_RETENTION_DAYS:-90}"
APPLY=0

if [[ "${1:-}" == "--apply" && $# == 1 ]]; then
  APPLY=1
elif [[ $# -gt 0 && "${1:-}" != "--dry-run" ]]; then
  echo "Usage: $0 [--dry-run | --apply]" >&2
  exit 2
fi
if ! [[ "$RETENTION_DAYS" =~ ^[1-9][0-9]{0,3}$ ]] || (( RETENTION_DAYS > 3650 )); then
  echo "EAD_D1_BACKUP_RETENTION_DAYS must be an integer from 1 through 3650." >&2
  exit 2
fi
if ! python3 - "$CONFIG" "$EXPECTED_ID" <<'PY'
import sys
import tomllib
with open(sys.argv[1], "rb") as source:
    config = tomllib.load(source)
if not any(d.get("binding") == "CONTENT_DB" and d.get("database_name") == "eadd1" and d.get("database_id") == sys.argv[2]
           for d in config.get("d1_databases", [])):
    sys.exit(1)
PY
then
  echo "Refusing to prune: wrangler.toml does not bind CONTENT_DB to the expected eadd1 database ID." >&2
  exit 2
fi
if [[ ! -d "$BACKUP_DIR" || -L "$BACKUP_DIR" ]]; then
  echo "Private D1 backup directory does not exist or is a symlink: $BACKUP_DIR" >&2
  exit 2
fi
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd)"
now="$(date -u +%s)"
cutoff=$(( now - RETENTION_DAYS * 86400 ))
shopt -s nullglob
backups=("$BACKUP_DIR"/eadd1-*.sql)
removed=0
for sql in "${backups[@]}"; do
  [[ -f "$sql" && ! -L "$sql" && -s "$sql" ]] || { echo "Keeping unsafe/empty backup for manual review: $(basename "$sql")" >&2; continue; }
  checksum="$sql.sha256"
  manifest="$sql.manifest.json"
  [[ -f "$checksum" && ! -L "$checksum" && -f "$manifest" && ! -L "$manifest" ]] || { echo "Keeping incomplete backup for manual review: $(basename "$sql")" >&2; continue; }
  actual_hash="$(sha256sum -- "$sql" | awk '{print $1}')"
  [[ "$(cat -- "$checksum")" == "${actual_hash}  $(basename "$sql")" ]] || { echo "Keeping checksum-invalid backup for manual review: $(basename "$sql")" >&2; continue; }
  created="$(python3 - "$manifest" "$EXPECTED_ID" "$(basename "$sql")" "$actual_hash" <<'PY'
import datetime as dt
import json
import sys
p, expected_id, filename, digest = sys.argv[1:]
try:
    with open(p, encoding="utf-8") as source:
        data = json.load(source)
    if (data.get("database_name") != "eadd1" or data.get("database_id") != expected_id
            or data.get("backup_file") != filename or data.get("sha256") != digest):
        raise ValueError("identity/hash mismatch")
    stamp = dt.datetime.fromisoformat(data["created_at"].replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("timestamp missing timezone")
    print(int(stamp.timestamp()))
except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
    print(f"Invalid manifest: {error}", file=sys.stderr)
    sys.exit(1)
PY
)" || { echo "Keeping manifest-invalid backup for manual review: $(basename "$sql")" >&2; continue; }
  if (( created < cutoff )); then
    if (( APPLY )); then
      rm -- "$sql" "$checksum" "$manifest"
      printf 'Removed verified expired backup: %s\n' "$(basename "$sql")"
      (( removed += 1 ))
    else
      printf 'Would remove verified expired backup: %s\n' "$(basename "$sql")"
    fi
  fi
done
if (( ! APPLY )); then
  printf 'Dry run only; use --apply to delete verified backups older than %s days.\n' "$RETENTION_DAYS"
else
  printf 'Removed %s expired backup set(s); no current backup was changed.\n' "$removed"
fi
