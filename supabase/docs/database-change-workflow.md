# Database change workflow (design)

**Status:** Adopted  
**Applies to:** Shared Supabase Postgres `etilowirjbuyknsfdtpt`  
**Migration source of truth:** `/supabase/migrations/*.sql` at monorepo root  

---

## 1. Goals

- Single, reviewable path for schema changes (PRs, CI, rollback story).
- No drift between “what’s in git” and production.
- Safe adoption of a database that already existed before CLI linking (`supabase db pull --remote` baseline).
- Clear ownership so two teams don’t fight the same table.

---

## 2. Standard loop (happy path)

```mermaid
flowchart LR
  A[supabase migration new] --> B[Edit SQL locally]
  B --> C[supabase db reset locally]
  C --> D[PR review]
  D --> E[supabase db push --remote --dry-run]
  E --> F[supabase db push --remote]
  F --> G[Regenerate schema.generated.sql optional]
```

1. `supabase migration new add_foo_column`
2. Edit the new file; use **additive** changes when possible (`ADD COLUMN IF NOT EXISTS`, new tables, new indexes CONCURRENTLY in raw SQL if needed).
3. `supabase db reset` — applies **all** migrations + seeds on local Postgres; smoke test.
4. Open PR; owner of table signs off.
5. `supabase db push --remote --dry-run` against linked prod — confirm only expected files run.
6. `supabase db push --remote`
7. Optionally refresh `supabase/schema.generated.sql` for developers who read DDL without linking.

---

## 3. Destructive changes — expand / contract

Avoid breaking changes in a single deploy.

| Phase | Example |
| --- | --- |
| **Expand** | Add new column `foo_v2`; dual-write in app; backfill job |
| **Migrate** | Switch reads to `foo_v2` |
| **Contract** | Drop old column `foo` in a later migration |

Never drop columns, tighten enums, or remove tables in the same release that still has old app versions in the wild.

---

## 4. Out-of-band recovery (someone edited prod in SQL editor)

1. Do **not** revert the remote by hand unless incident response.
2. Run `supabase db pull --remote` — generates a migration that matches reality.
3. Commit + PR: “Capture accidental prod drift.”
4. Follow up: disable dashboard DDL access for non-break-glass roles.

---

## 5. CI automation (recipe)

- **PR:** `supabase db lint` (when available) or `supabase db diff` against shadow DB.
- **Optional:** spin up ephemeral Postgres, `supabase db reset`, run app integration tests.
- **Deploy:** human-gated `supabase db push --remote` from maintainer machine or release job with `SUPABASE_ACCESS_TOKEN` + DB password secret.

Do not embed production DB passwords in repo; use CI secrets.

---

## 6. Supabase-specific gotchas

### 6.1 `auth` schema

Managed by Supabase Auth. **Do not** fork `auth.users` or replicate password logic. Prefer `auth.jwt()` / server-side `getUser()` in Edge Functions.

### 6.2 Storage

Bucket **metadata** and policies may not be fully represented in `db pull` depending on CLI version. Track buckets in [nonschema-infra-inventory.template.md](nonschema-infra-inventory.template.md).

### 6.3 Extensions

Verify with `SELECT * FROM pg_extension;`. If dashboard enabled `vector`, `postgis`, etc., ensure a migration contains `create extension if not exists ...` when adopting a fresh environment.

### 6.4 Realtime & cron

Publication names and Edge schedules are **not** migrations. Document in non-schema inventory.

### 6.5 RLS

All user tables stay RLS-enabled. New tables ship with policies in the same migration that creates the table. The exception is a table only the server uses: enable RLS with no policy, revoke everything from `PUBLIC`, `anon` and `authenticated`, and grant `service_role` only what it needs.

---

## 7. Backup & recovery

| Layer | Mechanism |
| --- | --- |
| Platform | Supabase PITR / managed backups |
| Operator | [`scripts/backup-supabase-prod.sh`](../../scripts/backup-supabase-prod.sh) (schema + public + auth + storage + roles) |

Restore order: roles → schema → auth data → public data → storage metadata.

---

## 8. Rollback

- **Forward-fix preferred:** new migration reverses bad data or adds compensating column.
- **Never** delete rows from `supabase_migrations.schema_migrations` on production without platform support.
- **App flags:** disable code paths that depend on new schema before contracting.

---

## 9. Reference links

- [Supabase CLI migrations](https://supabase.com/docs/guides/cli/local-development#database-migrations)
- [Monorepo quick reference](../README.md)
- [Legacy archive](../../legacy/README.md)
