#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG="$ROOT/wrangler.toml"
EXPECTED_ID="d63b188d-43d4-406f-9473-b0413217b2b3"
BACKUP_DIR="${EAD_D1_BACKUP_DIR:-$ROOT/.private-d1-backups}"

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
  echo "Refusing to export: root wrangler.toml does not bind CONTENT_DB to the expected eadd1 D1 database ID." >&2
  exit 2
fi

mkdir -p "$BACKUP_DIR"
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd)"
chmod 700 "$BACKUP_DIR"
umask 077
STAMP="$(date -u +%Y%m%dT%H%M%SZ)-$$"
OUTPUT="$BACKUP_DIR/eadd1-$STAMP.sql"

cleanup_failed_export() {
  status=$?
  if (( status != 0 )); then
    rm -f "$OUTPUT" "$OUTPUT.sha256"
  fi
}
trap cleanup_failed_export EXIT

cd "$ROOT"
npx wrangler d1 export eadd1 --remote --output "$OUTPUT"
if [[ ! -s "$OUTPUT" ]]; then
  echo "D1 export finished without producing a non-empty backup file." >&2
  exit 1
fi
chmod 600 "$OUTPUT"
(
  cd "$BACKUP_DIR"
  sha256sum "$(basename "$OUTPUT")" > "$(basename "$OUTPUT").sha256"
)
chmod 600 "$OUTPUT.sha256"
printf 'D1 backup created: %s\n' "$OUTPUT"
printf 'This export may contain private reader contact details; keep it outside Git and protect its storage.\n'
