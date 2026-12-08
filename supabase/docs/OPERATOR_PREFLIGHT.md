# Operator preflight (before first `db pull` / `db push`)

Complete **in order**:

1. **PITR / backup snapshot** — Supabase Dashboard → Database → Backups (enable PITR if available).
2. **Local SQL dumps** — from repo root: [`scripts/backup-supabase-prod.sh`](../../scripts/backup-supabase-prod.sh) (requires `DATABASE_URL` to direct Postgres `:5432`).
3. **Non-schema inventory** — fill [`nonschema-infra-inventory.template.md`](nonschema-infra-inventory.template.md) and save a copy under `backups/` (gitignored).

Then run [`scripts/sync-remote-baseline.sh`](../../scripts/sync-remote-baseline.sh) or the equivalent manual CLI steps in [`README.md`](../README.md).
