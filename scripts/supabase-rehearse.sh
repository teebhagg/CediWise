#!/usr/bin/env bash
# Apply pending migrations on a local database built from the ones production already has.
# Usage: scripts/supabase-rehearse.sh APPLIED_VERSIONS_FILE [REPO_ROOT]   (one version per line)
# Touches only a throwaway local stack. shortcut: the tables are empty, so a new constraint
# that existing production rows would break is not caught; add anonymised data if that matters.
set -euo pipefail

applied="$1"
root="${2:-$(cd "$(dirname "$0")/.." && pwd)}"
work="$(mktemp -d)"
trap 'supabase stop --workdir "$work" --no-backup >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

[[ -s "$applied" ]] || { echo "No applied versions listed; refusing to guess." >&2; exit 1; }

cp -R "$root/supabase" "$work/supabase"
# Own name and ports, so it can run beside a developer's stack. Seeds assume the newest schema.
sed -E -i.bak 's/^project_id = .*/project_id = "rehearse"/; s/543([0-9]{2})/573\1/g; /^\[db\.seed\]/,/^enabled/ s/^enabled = true/enabled = false/' "$work/supabase/config.toml"

rm "$work"/supabase/migrations/*.sql
while read -r version; do
  files=("$root/supabase/migrations/${version}_"*.sql)
  [[ -e "${files[0]}" ]] || { echo "Production has migration $version, which the repository does not." >&2; exit 1; }
  cp "${files[0]}" "$work/supabase/migrations/"
done < "$applied"

supabase db start --workdir "$work"
if [[ "${REPORT_DRIFT:-}" == 1 ]]; then
  # Changes made to production by hand show up here. Informational: some differences are expected.
  echo "--- Differences between production and its recorded migrations"
  supabase db diff --remote --workdir "$work" || echo "Could not check for differences."
fi
cp "$root"/supabase/migrations/*.sql "$work/supabase/migrations/"
supabase migration up --include-all --workdir "$work"
echo "Rehearsal passed: every pending migration applied."
