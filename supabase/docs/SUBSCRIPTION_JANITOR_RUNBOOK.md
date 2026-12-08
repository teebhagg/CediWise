# Subscription janitor operator runbook

This runbook is for the project owner/operator. It does not authorize a hosted run, schedule change, or environment change. The janitor endpoint defaults to `mode=report_only`; only the owner should enable or invoke `mode=apply` after reviewing the target project and candidates.

## Local behavior

- `report_only` is the default and returns candidates without changing subscription rows.
- `apply` requires `ENABLE_AUTO_DOWNGRADE=true`. With the flag unset or false, it records a skipped run and writes no subscription changes.
- Candidate groups include period-end cancellations, overdue Mobile Money renewals, grace expiry, ended trials, and pending cadence changes.
- Cancellation applies only after both the scheduled start and paid period end are in the past. The update is guarded by the selected subscription state and dates.
- A grace-period Mobile Money stop expires through the grace-expiry group at `grace_period_end`; reminder candidates are read only from active and trial subscriptions.
- Runs report candidate truncation and per-group failures. An incomplete or failed run needs operator review before the next apply run.

## Owner-operated rollout

1. Verify the hosted project reference and the deployed function version. Do not rely on a local checkout to infer hosted state.
2. Keep `ENABLE_AUTO_DOWNGRADE` unset or false. Schedule one authenticated `mode=report_only` run per day for about a week.
3. Review each day's candidate groups, including cancellations and grace expiry, against the subscription rows and payment evidence. Resolve unexpected candidates before proceeding.
4. After review, the owner may set `ENABLE_AUTO_DOWNGRADE=true` and schedule one authenticated `mode=apply` run per day. Keep the schedule and flag change under the owner's deployment process.
5. Alert on a missing heartbeat, `failed` or `incomplete` status, non-zero failure counts, truncation, or unexpected candidate volume. Pause apply runs until the owner resolves the cause.
6. Review the next report-only output after any code or configuration change before allowing apply again.

No hosted project, schedule, secret, or runtime setting was changed while preparing this document.
