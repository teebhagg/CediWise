#!/usr/bin/env bash
# One-time (or recovery) sync: link project and pull current production schema into supabase/migrations.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v supabase >/dev/null 2>&1; then
  echo "Install Supabase CLI: https://supabase.com/docs/guides/cli" >&2
  exit 1
fi

echo "Logging in (opens browser if needed)..."
supabase login

echo "Linking project etilowirjbuyknsfdtpt..."
supabase link --project-ref etilowirjbuyknsfdtpt

echo "Pulling remote schema (creates timestamped migration + stamps schema_migrations)..."
supabase db pull --remote

echo "Verifying no drift vs migration files..."
supabase db diff --remote

echo "Done. Commit the new supabase/migrations/*_remote_schema.sql file."
echo "If 99999999999999_fix_schema_drift_if_missing.sql sorts BEFORE the new baseline, rename it to a later timestamp."
