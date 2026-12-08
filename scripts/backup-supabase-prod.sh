#!/usr/bin/env bash
# Full belt-and-suspenders backup before supabase db push (or any prod DDL).
# Requires: supabase CLI, DATABASE_URL or CONN set to direct Postgres URI (:5432).
set -euo pipefail

CONN="${CONN:-${DATABASE_URL:-}}"
if [[ -z "${CONN}" ]]; then
  echo "Set DATABASE_URL or CONN to postgresql://postgres:PASSWORD@db.<ref>.supabase.co:5432/postgres" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="${ROOT}/backups/dump-${TS}"
mkdir -p "${OUT}"

echo "Writing backups to ${OUT}"

supabase db dump --db-url "${CONN}" -f "${OUT}/schema.sql"
supabase db dump --db-url "${CONN}" --data-only -f "${OUT}/data-public.sql"
supabase db dump --db-url "${CONN}" --data-only --schema auth -f "${OUT}/data-auth.sql"
supabase db dump --db-url "${CONN}" --data-only --schema storage -f "${OUT}/data-storage.sql"
supabase db dump --db-url "${CONN}" --role-only -f "${OUT}/roles.sql"

ls -lh "${OUT}"
echo "Done. Verify row counts vs live DB before proceeding."
