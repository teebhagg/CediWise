# Full-scale audit — current working tree

**Reviewed:** 2026-10-28 (SMS privacy follow-up: 2026-11-17; budget history/source follow-up: 2026-11-29; other findings were not re-reviewed)
**Status:** Local source and automated-check phase complete; production, device, accessibility and live authorization validation remain open.  
**Scope:** Current working tree across mobile, public web, dashboard and Supabase. Read-only except for audit documentation.

## Executive findings

| Priority | Status | Finding |
| --- | --- | --- |
| High | **Verified source gap; live impact Needs Validation** | Multiple dashboard Server Actions use the service-role client without checking admin membership inside each exported action. Some sibling actions are guarded; coverage is inconsistent. The dashboard test suite does not test action authorization. |
| High | **Verified current-source mismatch** | Mobile and web 2026 PAYE fallback bands use the earlier schedule. GRA publishes revised bands effective 1 September 2026. The website always uses the stale static fallback; the mobile app may use a remote tax_config row that was not inspected. |
| High | **Verified check failures in current working tree** | Mobile/web TypeScript checks fail. Dashboard TypeScript passes. Dashboard and web lint fail; mobile lint passes with warnings. These results include staged, modified and untracked user changes and have not been compared with a clean base. |
| Medium | **Source and isolated local checks passed; device/hosted Needs Validation (2026-11-29)** | Local source bounds startup retention, pages the online ledger, and binds totals/search/pages to a budget history revision. Migrations applied only to isolated local project `cediwise-history-a1-check`; its pgTAP suite passed 182 checks, including mutation receipt recovery and rollover revision/amount guards. A synthetic request-stage performance baseline is recorded; device behavior, hosted migration state and end-to-end performance have not been verified. |
| Medium | **Verified structure; maintainability risk Inferred** | The mobile SMS import hook coordinates permissions, multiple import paths, Android lifecycle/catch-up, server submission, notifications, budget hydration and review-queue work. The test inventory contains transport tests but no direct hook-orchestration tests. Budget and SME sync duplicate the bounded “flush until selected IDs clear” loop, but differ in per-user serialization, analytics and domain ordering; no runtime performance regression was measured. |
| Medium | **Resolved in source follow-up; device Needs Validation** | Android's normal path no longer sends SMS bodies with structured candidates or retries rejected candidate requests as raw SMS. Legacy queued raw fields are scrubbed before native upload. Focused privacy/queue tests pass; native build, device behavior and deployed backend compatibility remain unverified. |
| Medium | **Local source/database fix verified; remote exposure and cleanup Needs Validation** | The legacy handler now stores no sender/body and retains only reversal identifiers in `parsed`. Local migrations enforce this policy and were applied to the CediWise Docker Supabase database, which had zero rows to scrub. Remote migration/data state, the 180-day purge, and request/telemetry logging remain unverified. |
| Medium | **Verified EAS configuration; artifact Needs Validation** | Development, preview and production EAS profiles set the live MoMo Auto-add flag to false, and the client treats that as a hard kill switch. Manual/history import is present in source; installed artifacts were not inspected. |
| Medium | **Local checks passed; remote/runtime Needs Validation** | The SMS privacy migrations and scoped pgTAP checks passed locally. Remote migration state, retention schedule, HMAC secret, Android/iOS permissions and foreground/background behavior were not checked against a live project or device. |

## Security and authorization

**Verified:** createAdminClient() uses the Supabase service-role credential and bypasses RLS. The dashboard layout checks the current user before rendering pages, but exported Server Actions need their own authorization. Unguarded examples include dashboard metrics, user/profile operations, tax configuration, lessons, feedback, progress, T-Bill rates, campaign listing, and email/SMS recipient builders. fetchDashboardAlerts() delegates to an unguarded metrics action. Some email/SMS campaign queue/list actions and announcement send/delete actions call requireAdminUser().

**Inferred:** If the unguarded actions are reachable to a caller without an admin session, data could be exposed or privileged records changed. This audit did not invoke an action ID or establish deployed reachability. See [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

**Verified local migration only:** supabase/migrations/20261023083256_secure_public_campaign_access.sql enables RLS and narrows grants on app-version and campaign/recipient tables, and adjusts function execution grants. No remote migration history or live privileges were queried.

## Financial-rule cross-check

The local mobile and web fallback schedules use these monthly band widths: GHS 490 at 0%, 110 at 5%, 130 at 10%, 3,166.67 at 17.5%, 16,000 at 25%, 30,520 at 30%, then 35% above the prior cumulative bands. The mobile literacy calculator separately labels its schedule as 2025.

GRA's current PAYE page gives the 2026 monthly schedule as GHS 588 at 0%, then 80 at 5%, 100 at 10%, 2,900 at 17.5%, 16,000 at 25%, 30,332 at 30%, and 35% above GHS 50,000; it states these rates took effect on 1 September 2026. The source fallbacks are therefore stale for the current date. The mobile active remote configuration may override its fallback, but that value was not inspected. [GRA PAYE schedule](https://gra.gov.gh/domestic-tax/tax-types/paye/)

**Verified match:** The source's GHS 69,000 SSNIT maximum matches SSNIT's 2026 notice. **Verified model gap:** the calculation config does not model SSNIT's published GHS 587.80 minimum insurable earnings. Validate low-income and partial-month cases with a payroll specialist before relying on those results. [SSNIT 2026 insurable earnings notice](https://www.ssnit.org.gh/wp-content/uploads/2026/01/Public-Notice-Min-Max-Insurable.pdf)

**Verified match with limits:** GRA's 2026 VAT guidance gives 15% VAT plus 2.5% NHIL and 2.5% GETFund (20% effective), and a GHS 750,000 registration threshold for businesses dealing in goods. The local VAT engine uses those values. The separate source rule that all service providers register regardless of turnover still needs legal validation against the Act/guidelines. [GRA VAT guidance](https://gra.gov.gh/domestic-tax/tax-types/vat/)

## Automated checks run

### Android SMS source follow-up — 2026-10-27

- Structured mobile requests carry candidate fields and an opaque legacy dedupe digest only; the raw-body fallback was removed. The server rejects legacy raw fields inside structured candidates and bounds body/sender/timestamp inputs.
- Same-user capture pauses preserve queued items during temporary auth, gate or permission loss; explicit opt-out/logout/account changes still clear them.
- Structured imports now use server category rules based on event type/counterparty and the message's budget-cycle date.
- Focused mobile SMS Jest suites and server SMS Vitest suites pass; feature-scoped mobile lint is clean. The mobile-wide TypeScript check still fails on current-tree errors outside SMS files.
- Development/preview EAS URL configuration, remote migrations/RPC behavior, Android build, device permission/reboot/retry behavior and Play approval remain unverified. Live import stays disabled.

| Check | Result |
| --- | --- |
| Mobile Jest, pre-follow-up baseline | 77/79 suites passed; 750/756 tests passed. Four SMS-client cases required a test URL; two formatter assertions were stale. These findings were addressed after this baseline; see the complete follow-up result below. |
| Focused mobile SMS Jest, 2026-10-27 | 7 suites and 42 tests pass with fetch mocked and a test-only `.invalid` URL. No endpoint was contacted. |
| Mobile Jest, full follow-up | 80 suites, 762 tests passed. |
| Focused server SMS Vitest, 2026-10-27 | 4 files and 39 tests pass with no shutdown timeout. |
| Dashboard Vitest | 4 files, 18 tests passed. |
| Public-web Vitest, full follow-up | 6 files, 50 tests passed with no shutdown timeout. |
| TypeScript | Dashboard passes. Mobile and web fail with multiple errors in the current working tree. Web errors include missing Vitest globals in tests and unrelated source-level errors. |
| Lint | Mobile exits 0 with 11 warnings. Dashboard has 4 errors and 7 warnings. Web has 125 errors and 2 warnings; the default command also scans generated .output artifacts. |

No coverage reports were generated. No browser/e2e suite, Supabase function test, migration test, database query, provider call, build, performance profile, device session or screen-reader exercise was run.

## Open validation work

1. Probe each privileged action as anonymous, ordinary user and admin in a controlled non-production environment; add action-level tests.
2. Reconcile PAYE effective-date behavior, the live mobile config and all fallback calculators against official guidance; verify with a Ghana payroll specialist.
3. Test budget hydration above 500 transactions, offline queue restart/retry and account switching with fixtures or a disposable local database.
4. Review the SMS migrations/RPC grants; stop legacy raw-body persistence and scrub existing bodies while preserving approved metadata; verify the 180-day metadata purge, then keep Auto-add disabled until its release gates are proven and validate the artifact flag, HMAC configuration, Android permissions/worker and iOS Shortcut flow on supported builds.
5. Triage TypeScript/lint results against a clean base and the staged/dirty current tree. Resolve the two formatter test expectations after deciding product copy.
6. Run responsive browser/device, VoiceOver/TalkBack, performance and provider/webhook checks in controlled environments; record each result separately from source evidence.
