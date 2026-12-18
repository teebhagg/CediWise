# CediWise — Supabase (canonical)

All database migrations, Edge Functions, and seeds for the shared Supabase project **`etilowirjbuyknsfdtpt`** live **at this repo root** (`/supabase`), not inside individual app folders.

## Quick commands

| Goal | Command |
| --- | --- |
| First-time link + baseline | `./scripts/sync-remote-baseline.sh` |
| New migration | `supabase migration new short_description` |
| Apply to production | `supabase db push --remote` (after `supabase link`) |
| Dry run | `supabase db push --remote --dry-run` |
| Pick up ad-hoc prod edits | `supabase db pull --remote` → commit new file |
| Local reset (all migrations + seeds) | `supabase db reset` |
| Regenerate schema snapshot | `supabase db dump --remote --schema public -f supabase/schema.generated.sql` |

**Operator checklist before first push:** [docs/OPERATOR_PREFLIGHT.md](docs/OPERATOR_PREFLIGHT.md)

**Full workflow & governance:** [docs/database-change-workflow.md](docs/database-change-workflow.md)

## Layout

```
supabase/
  config.toml          # CLI config (from supabase init)
  migrations/          # ONLY source of DDL for production
  functions/           # Edge Functions (deploy: supabase functions deploy <name>)
  seeds/               # Optional seed data for local db reset
  schema.generated.sql # Read-only DDL snapshot (regenerate after changes)
  docs/                # Runbooks + non-schema inventory template
```

## Rules

1. **No hand-edited SQL in the Supabase Dashboard** on production once this workflow is active — changes go through PRs and `supabase/migrations/*.sql`.
2. **Never re-apply** files under [`/legacy`](../legacy/) — they are archived only.
3. **Baseline first:** `supabase db pull --remote` must run once to create `*_remote_schema.sql` before relying on `db push` for new environments.
4. **Drift fix:** `99999999999999_fix_schema_drift_if_missing.sql` must sort **after** the baseline file. If your baseline timestamp is lexicographically larger, rename the drift file.

## Edge Functions (current)

| Directory | Purpose |
| --- | --- |
| `paystack-initiate` | Hosted checkout / Paystack initialize (`SUPABASE_ANON_KEY` required for `getUser`) |
| `paystack-momo-charge` | Ghana MoMo `POST /charge` + idempotency (`SUPABASE_ANON_KEY`) |
| `paystack-momo-status` | Poll transaction by reference (`SUPABASE_ANON_KEY`) |
| `paystack-webhook` | Paystack event handler (reference idempotency via `paystack_applied_charges`) |
| `billing-paystack-manage-link` | Authenticated, owner-scoped Paystack hosted subscription management link for card subscribers |
| `subscription-janitor` | Authenticated POST. Defaults to report-only; apply mode plus `ENABLE_AUTO_DOWNGRADE=true` updates overdue MoMo, expired grace, and expired trials. |
| `subscription-reminders` | Authenticated daily POST. Claims and sends opted-in MoMo renewal and trial-end reminders. |
| `send-announcement` | Admin announcements |
| `daily-cash-flow-check` | Scheduled / utility |
| `delete-account` | User account deletion |

Deploy naming matches folder name (rename from legacy `paystack-initiates` → **`paystack-initiate`**).

### Subscription janitor operator notes

- Every non-OPTIONS request must be a POST with `x-internal-service-token`. The function checks `CRON_SECRET` first and falls back to `SUPABASE_SERVICE_ROLE_KEY` only when `CRON_SECRET` is unset.
- Requests default to report-only. Review the candidate response before enabling writes. Apply mode requires `?mode=apply` and `ENABLE_AUTO_DOWNGRADE=true`.
- Report-only makes no subscription changes; it records a heartbeat row in `subscription_janitor_runs` for operations monitoring.
- A hosted schedule that sends a bare POST will only produce a report. Confirm the schedule includes the apply mode and internal token, and review a report-only run before enabling or changing the hosted schedule. Hosted configuration was not checked as part of this local change.
- Schedule `subscription-reminders` once daily with `x-internal-service-token` set from `CRON_SECRET`; the function uses Ghana's UTC calendar date. The schedule and `EXPO_ACCESS_TOKEN` are hosted operator settings and were not changed or verified here.
- New eligible subscriptions receive a 15-day trial from `billing-bootstrap-subscription`. Existing `trial_ends_at` values are retained. The janitor moves expired unpurchased trials to free; a stacked tier is promoted only when the service-only paid-period ledger proves a contiguous same-tier, same-cadence paid period from trial end. Other paid trial cases enter the admin reconciliation queue before leaving the trial state.
- The additive migration records refund, dispute, invoice-failure and successful-charge lifecycle events without changing refund/dispute entitlements; it also adds service-only paid-period and recurring-provider binding ledgers. Paid-period proof and initial provider binding commit with the atomic charge. Quote expiry releases its slot without marking the payment reference consumed, so an on-time payment can still apply after a delayed webhook.
- Card quotes, direct card initiation and MoMo charge starts use a shared per-user checkout reservation under an advisory lock. The reservation rechecks pending trial purchase state while holding that lock; applied charges and provider-confirmed failures close it.
- The migration stops when old live checkout references or multiple pending MoMo attempts would violate the new single-pending constraints. Settle those attempts before retrying the migration. Existing Paystack recurring subscriptions require provider-verified user bindings before the new webhook mapping is used for them; do not backfill from old client-writable subscription fields.
- Card subscribers can request a Paystack-hosted management link through `billing-paystack-manage-link` only when a server-written binding ties that provider subscription code to their account. The provider page supports authorization updates and cancellation. The endpoint was not called against Paystack in this local source change.

## Table ownership (PR review)

| Area | Owns (examples) |
| --- | --- |
| Mobile product | `subscriptions`, `profiles`, `budget_*`, `sme_*`, `debts`, `recurring_expenses`, `vaults`, `flm_*` |
| Dashboard | `admin_users`, `subscription_activity_log`, `sms_campaigns`, `email_campaigns`, `announcements` |
| Web official | `feedback`, `app_versions` |

## Seeds

Configured in `config.toml` → `[db.seed]` → `sql_paths`. Loaded **after** migrations on `supabase db reset` only.
