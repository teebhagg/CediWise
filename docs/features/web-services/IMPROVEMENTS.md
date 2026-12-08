# CW-WEB-02 — Public web services and lead capture improvements

**Last reviewed:** 2026-12-01  
**Evidence basis:** `docs/features/web-services/CURRENT_STATE.md`; web source, tests, TypeScript, lint, production build and local migration source. Hosted migration, provider delivery and deployed runtime were not probed.

**Confirmed grill-me decision (2026-10-28):** Every privileged action, including any retained feedback-list operation, is admin-only. Public submission endpoints remain available only under their own public-input contracts.

## A. Fix existing defects

### A1. Remove or authorize the service-role feedback listing action — P1

**Status (2026-12-01):** Implemented locally by removing the unused web export; the dashboard's separate admin-guarded action remains. Production deployment and live endpoint behavior are not verified.

- **Evidence:** The unused public-web `listFeedback` export has been removed; package build confirms only `submitFeedback` remains registered in that module. The dashboard has its own admin-guarded action. Source paths: `cediwise-web-official/src/serverFns/feedback.functions.ts`, `cediwise-dashboard/lib/actions/feedback.ts`.
- **User benefit:** Prevents private feedback text and contact details from being exposed if the action is externally callable.
- **Approach:** Delete the unused privileged export if it has no legitimate caller; otherwise make it server-only and require verified administrator identity at the action boundary, with bounded fields/results.
- **Complexity:** S.
- **Dependencies:** Feedback admin workflow, framework server-function exposure semantics and admin identity contract.
- **Risks:** Removing a hidden internal caller could break triage; search all callers and confirm an authorized replacement first.
- **Test strategy:** Anonymous, ordinary-user, non-admin-staff and admin invocation tests; inspect generated/server route exposure and verify public submission remains functional.
- **Priority:** P1; treat as P0 if an unauthenticated path is confirmed to return private records.

## B. Refine existing capabilities and workflows

### B1. Give each public endpoint an explicit abuse and failure contract — P2

**Status (2026-12-01):** Implemented locally and verified by package tests, TypeScript, lint and production build. The limiter migration is intentionally unapplied.

- **Evidence:** Source now includes route-specific atomic database limits, provider timeouts, sanitized failure logs, submission idempotency and validated release metadata. The limiter migration is present locally but intentionally unapplied, so database enforcement is not active until applied. Relevant sources: `cediwise-web-official/server/lib/publicRateLimit.ts`, `server/lib/githubRelease.ts`, `server/lib/newsletter.ts`, and `supabase/migrations/20261201143000_web_service_public_request_controls.sql`.
- **User benefit:** Users receive reliable feedback and confirmations; administrators can separate invalid input, abuse and provider failure.
- **Approach:** Define per-route schema, authentication, throttling, privacy, retention, idempotency and response contract; add bounded provider-failure logs without request-body secrets/PII.
- **Complexity:** M.
- **Dependencies:** Supabase service role, Resend, Google Directory, release hosting, SMS import auth and deployment configuration.
- **Risks:** Shared throttles can block legitimate traffic; set per-endpoint limits and safe retry semantics.
- **Test strategy:** Schema/auth/rate-limit tests, provider timeout and duplicate submission tests, and empty/missing release record tests.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Give submitters a privacy-safe request receipt and status — P3

**Status (2026-12-01):** Implemented locally for feedback and reports with sender-scoped references, accessible received state and same-page retry IDs. The persistence migration is intentionally unapplied.

- **Evidence:** **Verified scope:** public forms accept feedback/signup/contact requests; a common request-status experience was not established in source review. Relevant source: `cediwise-web-official/src/serverFns/feedback.functions.ts`.
- **User benefit:** Users know the submission was accepted and what response to expect.
- **Approach:** Return a non-sensitive receipt/status token for supported request types and show clear retention and contact expectations; do not expose internal triage data.
- **Complexity:** M.
- **Dependencies:** Feedback/support data model, email confirmation policy and privacy retention rules.
- **Risks:** A guessable receipt could reveal submissions; use unguessable scoped tokens and rate limits.
- **Test strategy:** Authorization/ownership tests, duplicate submission and token-guessing tests, accessible confirmation announcements.
- **Priority:** P3.

## Confirmed decisions

- Limits: report/feedback 3 per email and 50 total per 10 minutes; newsletter 3 per email and 25 total per hour; beta 3 per email and 25 per day.
- Feedback/report use nullable UUID submission IDs; limiter state stores HMACed email keys and expires after one day.
- Confirmation copy acknowledges receipt without promising a response time. Migration remains unapplied.

