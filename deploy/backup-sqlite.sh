#!/usr/bin/env bash
set -euo pipefail

# Daily online hot backup for SQLite WAL database using Node 24 built-in node:sqlite (VACUUM INTO)
# Zero downtime, crash-consistent snapshot, compressed with gzip, retains last 7 days.

CONTAINER_NAME="${CONTAINER_NAME:-teacher-game-workbench}"
BACKUP_DIR="${BACKUP_DIR:-/opt/teacher-gen/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
STAMP="$(date +%Y%m%d-%H%M%S)"
TMP_IN_CONTAINER="/app/data/.backup-${STAMP}.db"
HOST_TMP="/opt/teacher-gen/data/.backup-${STAMP}.db"
OUT_FILE="${BACKUP_DIR}/app-${STAMP}.db.gz"

mkdir -p "${BACKUP_DIR}"

# Run online consistent snapshot inside running container (no service interruption)
docker exec "${CONTAINER_NAME}" node -e "
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('/app/data/app.db');
db.exec(\"VACUUM INTO '${TMP_IN_CONTAINER}'\");
db.close();
"

if [[ ! -f "${HOST_TMP}" ]]; then
  echo "[backup-sqlite] ERROR: Snapshot file not created: ${HOST_TMP}" >&2
  exit 1
fi

gzip -c "${HOST_TMP}" > "${OUT_FILE}"
rm -f "${HOST_TMP}"

# Prune backups older than RETENTION_DAYS
find "${BACKUP_DIR}" -type f -name 'app-*.db.gz' -mtime "+${RETENTION_DAYS}" -delete

echo "[backup-sqlite] OK: ${OUT_FILE} ($(du -h "${OUT_FILE}" | cut -f1))"
