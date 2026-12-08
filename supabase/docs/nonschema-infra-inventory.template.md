# Non-schema production inventory

`supabase db pull` captures **`public` schema DDL** and stamps migration history. It does **not** fully capture everything you need to rebuild a project.

Copy this file to `backups/nonschema-infra-<UTC-ts>.md` and fill before the first production `db push`.

## Extensions

Run:

```sql
SELECT extname, extversion FROM pg_extension ORDER BY extname;
```

| extname | extversion | Notes |
| --- | --- | --- |

## Storage

Dashboard → Storage: list buckets and note public/private.

| Bucket | Public | RLS notes |
| --- | --- | --- |

## Cron / scheduled jobs

If `pg_cron` enabled:

```sql
SELECT * FROM cron.job;
```

Dashboard → Edge Functions → Schedules (if used).

## Realtime

```sql
SELECT * FROM pg_publication_tables;
```

## Vault & secrets

- Dashboard → Project Settings → Vault
- Dashboard → Edge Functions → **Secrets** (list keys only, not values)

| Secret key name | Purpose |
| --- | --- |

## Restoration notes

If we had to create a **new** Supabase project: re-enable extensions, recreate buckets, re-set secrets, redeploy Edge Functions from `supabase/functions/`, reattach schedules.
