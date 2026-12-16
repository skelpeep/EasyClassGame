#!/usr/bin/env bash
set -euo pipefail

# Daily online hot backup for SQLite WAL database using Node 24 built-in node:sqlite (VACUUM INTO)
# Zero downtime, crash-consistent snapshot, compressed with gzip, retains last RETENTION_DAYS days.
# All paths are configurable via environment variables and default relative to this repository.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${APP_DIR:-$(cd "${SCRIPT_DIR}/.." && pwd)}"

CONTAINER_NAME="${CONTAINER_NAME:-teacher-game-workbench}"
DATA_DIR="${DATA_DIR:-${APP_DIR}/data}"
BACKUP_DIR="${BACKUP_DIR:-${APP_DIR}/backups}"
CONTAINER_DATA_DIR="${CONTAINER_DATA_DIR:-/app/data}"
DB_FILENAME="${DB_FILENAME:-app.db}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"

STAMP="$(date +%Y%m%d-%H%M%S)"
SNAP_NAME=".backup-${STAMP}.db"
TMP_IN_CONTAINER="${CONTAINER_DATA_DIR%/}/${SNAP_NAME}"
HOST_TMP="${DATA_DIR%/}/${SNAP_NAME}"
OUT_FILE="${BACKUP_DIR%/}/app-${STAMP}.db.gz"
OUT_TMP="${OUT_FILE}.tmp"

cleanup() {
  rm -f "${HOST_TMP}" "${OUT_TMP}"
}
trap cleanup EXIT

mkdir -p "${BACKUP_DIR}"

# Run online consistent snapshot inside running container (no service interruption)
docker exec \
  -e DB_PATH="${CONTAINER_DATA_DIR%/}/${DB_FILENAME}" \
  -e SNAP_PATH="${TMP_IN_CONTAINER}" \
  "${CONTAINER_NAME}" \
  node -e '
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync(process.env.DB_PATH);
const safeSnap = process.env.SNAP_PATH.replace(/'\''/g, "'\'''\''");
db.exec(`VACUUM INTO '\''${safeSnap}'\''`);
db.close();
'

if [[ ! -f "${HOST_TMP}" ]]; then
  echo "[backup-sqlite] ERROR: Snapshot file not created: ${HOST_TMP}" >&2
  exit 1
fi

gzip -c "${HOST_TMP}" > "${OUT_TMP}"
mv -f "${OUT_TMP}" "${OUT_FILE}"
rm -f "${HOST_TMP}"

# Prune backups older than RETENTION_DAYS
find "${BACKUP_DIR}" -type f -name 'app-*.db.gz' -mtime "+${RETENTION_DAYS}" -delete

echo "[backup-sqlite] OK: ${OUT_FILE} ($(du -h "${OUT_FILE}" | cut -f1))"
