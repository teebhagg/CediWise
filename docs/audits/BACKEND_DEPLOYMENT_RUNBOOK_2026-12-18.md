# Backend deployment runbook

Last reviewed: 2026-12-18. Target: production `etilowirjbuyknsfdtpt` ("CediWise Project"). Nothing here has been run against production.

## State (observed read-only, 2026-12-18)

- Production has 14 of 74 migrations. 60 are pending.
- Edge Functions in the repo but not in production: `ai-consent`, `billing-bootstrap-subscription`, `billing-paystack-manage-link`, `billing-plan-catalog`, `billing-schedule-downgrade`, `sme-receipt-ocr`, `subscription-reminders`, `tax-source-preview`.
- Production-only functions (not in the repo) are left alone by a deploy. Do not use any prune option.
- Vault has no secrets; `pg_net` is not installed (a migration installs it).

## Verified locally

- All 74 migrations apply on a copy of the production migration history with test subscriptions, momo attempts and the live tax row.
- Hotfix first (not recorded), then the full push: applies, and an old-app trial still works at both stages.
- Edge Function tests: 137 passed (`deno test --no-check`).
- Database tests: 536 ran; the two failures were in `server_managed_mobile_config` (fresh database had no tax row; one outdated expectation, now fixed). That file passes 15/15 with the tax row.

Not verified: the released app against the new backend (code comparison only), production data beyond the tax row, live Paystack, secret values.

## Before starting

- [ ] Commit (or move aside) `20261217120000_budget_history_export_entitlement.sql`, `20261218190000_add_ten_literacy_lessons.sql` and the `supabase/config.toml` change. Deploy from a clean, known commit.
- [ ] Back up: `DATABASE_URL='postgresql://postgres:PASSWORD@db.etilowirjbuyknsfdtpt.supabase.co:5432/postgres' scripts/backup-supabase-prod.sh`, and check the files are not empty. There is no simple undo for 60 migrations.
- [ ] `supabase login`, then `supabase link --project-ref etilowirjbuyknsfdtpt`. The folder is currently linked to a different project (`ihvnyefiazsksxsrauiv`).
- [ ] `supabase secrets list`: verify the required secret names are present without exposing values. Confirm privately in the Supabase production project that `PAYSTACK_SECRET_KEY` is a live-mode production key; a test key does not satisfy this gate. Paystack requires all six plan codes: `PAYSTACK_PLAN_BUDGET_MONTHLY`, `PAYSTACK_PLAN_BUDGET_QUARTERLY`, `PAYSTACK_PLAN_BUDGET_YEARLY`, `PAYSTACK_PLAN_SME_MONTHLY`, `PAYSTACK_PLAN_SME_QUARTERLY`, and `PAYSTACK_PLAN_SME_YEARLY`. Also verify `PAYSTACK_WEBHOOK_SECRET` if used, `GROQ_API_KEY`, `CRON_SECRET`, `EXPO_ACCESS_TOKEN`, and `OCR_SPACE_API_KEY` plus `SME_RECEIPT_OCR_*` if receipt scanning ships.
- [ ] In Paystack's plan settings, verify each referenced plan code belongs to this integration and has the expected GHS amount and monthly, quarterly, or annual interval. Do not rely on a trial checkout to validate plan codes; it skips recurring-plan configuration.
- [ ] Decide the Paystack in-app subscription question (app store purchase rules).

## Step 1: security hotfix (can go any time)

Run the contents of `supabase/migrations/20261218090000_hotfix_lock_subscription_writes.sql` in the dashboard SQL editor. **Do not record it as applied.** The later push must run it again: it restores the old-app trial path that `20261128163755` removes.

Effect: closes self-granted paid plans and the public billing log. Old apps can still start a trial; other direct subscription writes from the released app (such as downgrade) stop working.

## Step 2: full deploy (when the new build is submitted or approved)

`.github/workflows/supabase-deploy.yml` can do items 1–3 after a merge to `main`: it shows the comparison, rehearses the pending migrations, then waits for approval. It stays off until the repository variable `SUPABASE_DEPLOY_ENABLED` is `true` (setup is listed in the file). Back up first; the workflow does not.

The released apps (iOS 0.3.2, Android 0.3.0) lose AI features, payments and automatic vault rollovers once this runs.

1. `supabase db push --dry-run --include-all --remote` (without `--remote` it targets the local database): expect exactly the 60 pending files.
2. `supabase db push --include-all --remote`
3. `supabase functions deploy --project-ref etilowirjbuyknsfdtpt` (auth settings come from `config.toml`).
4. In the SQL editor, add the cleanup job's secrets:
   `select vault.create_secret('https://etilowirjbuyknsfdtpt.supabase.co', 'project_url');`
   `select vault.create_secret('<the CRON_SECRET value>', 'cron_secret');`
5. Point the Paystack webhook at `https://etilowirjbuyknsfdtpt.supabase.co/functions/v1/paystack-webhook` if it is not already.

## Step 3: check

- [ ] `supabase migration list --remote` shows nothing pending.
- [ ] Signed in as a test user: AI consent then chat; a Paystack test-mode payment in the isolated test environment; a budget entry and an SME sale sync. Live charge and refund checks require a separate approved release plan.
- [ ] As that user, updating your own `subscriptions.plan` changes nothing.
- [ ] Function logs show no 401 on `paystack-webhook`.
- [ ] Before enabling production checkout, verify production webhook delivery by an approved production transaction reference and confirm the durable applied charge, paid period, and resulting subscription entitlement. A test-mode payment does not satisfy this production gate. If no approved live transaction is available, leave the gate pending; do not initiate a live charge without its own approval and reconciliation plan.
- [ ] In the Paystack test environment, initialize a non-trial annual card checkout for Budget and SME and cancel before authorization. Confirm both configured annual plan codes are accepted; do not make a live charge as a release check.
- [ ] Next day: `subscription-janitor-report` ran (01:15) and returned 200.

## Step 4: release

Release app 0.4.0, then set `minimum_supported_version` to 0.4.0 in `app_versions` only after it is downloadable on both stores.

## If something breaks

Do not roll back only the webhook or subscription janitor after annual billing is enabled: the prior settlement path may reject a paid annual trial-stack checkout or promote an unpriced legacy cadence. Apply the migration defining `apply_paystack_subscription_charge_guarded` before deploying webhook and status functions that call it. Keep the annual-aware webhook, MoMo status, quote/release, direct MoMo guard, cadence scheduler, credit-upgrade handler, Paystack manage-link, janitor, and AI entitlement versions deployed together, or first stop new billing checkouts and use a forward repair that preserves verified paid-period evidence. The billing migration is forward-only; restoring a database backup can erase later payment evidence and requires an explicitly approved recovery plan. Do not hand-write reverse migrations under pressure. Any rollback rehearsal must include an annual trial-stack payment, an old MoMo attempt without an amount snapshot, an unpriced pending cadence, and duplicate webhook/status delivery.

## Open follow-ups

- After old versions are retired, a new migration should remove the trial insert path (the hotfix keeps it).
- Production has no scheduled call for `daily-cash-flow-check`, `generate-reminders` or `subscription-reminders` in the database. Confirm whether something external calls them.
