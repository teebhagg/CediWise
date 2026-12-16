# CW-WEB-02 — Public web services and lead capture

**Last reviewed:** 2026-12-11
**Evidence status:** The feedback server-function source still exposes submission only; the privileged `listFeedback` export remains absent. The in-app browser rendered the home, feedback, report, contact, changelog and admin Reports routes. Admin Reports was rechecked from a fresh tab after the dashboard's Supabase settings were pinned to local. Focused public-service and admin-report unit tests passed (27 and 8). Migration `20261201143000` is applied to local Supabase; hosted state, provider delivery and deployed behavior were not checked. No form was submitted. The first dashboard server's effective target before the config correction remains unproven.

## 1. Purpose and problem solved

Provides public contact, feedback, newsletter, beta signup, changelog, app-download and MoMo-import service endpoints for the website/mobile clients.

## 2. Target user and expected outcome

Prospective users, beta applicants, newsletter subscribers, feedback submitters and mobile clients importing structured MoMo events. Expected outcome varies by endpoint: receive confirmation, join a list, view release information, download an APK, or create a reviewed budget transaction.

## 3. Current capabilities and journey

Public routes/forms submit feedback, subscribe to newsletters and request beta membership. Feedback and reports return submission references and reuse request IDs for same-page retries. The feedback page offers a device-aware store review link and links to `/report`. Reports are saved before email delivery; administrators read them in the dashboard Reports page. Changelog reads version records; APK download resolves a verified GitHub APK asset; sitemap is generated server-side. `/api/v1/sms-import` accepts authenticated structured imports and delegates to parsing/category/idempotent insert code. The public web feedback module exports submission only; feedback listing remains in the separately guarded dashboard action.

## 4. Screens, components, hooks, state, services, persistence

- Public routes: cediwise-web-official/src/routes/contact.tsx, feedback.tsx, report.tsx, changelog.tsx and landing forms. Review link: src/components/feedback/LeaveReviewButton.tsx with src/lib/storeLinks.ts.
- Server functions: src/serverFns/feedback.functions.ts, report.functions.ts, newsletter.functions.ts, beta.functions.ts, changelog.functions.ts. Report logic: server/lib/reports.ts; shared schema: src/lib/websiteReport.ts.
- Endpoints: server/api/download-latest-apk.get.ts; server/api/v1/sms-import.post.ts; server/routes/sitemap.xml.get.ts.
- Data/integrations: feedback, website_reports (migration 20261124120000, RLS on with no policies, service-role access only), newsletter_subscribers, app_versions, SMS import tables/RPC; Supabase service-role REST, Resend, Google Directory API, Expo/app download hosting.
- SMS-specific code: server/lib/sms-import/.

## 5. Business rules, validation, calculations, edge cases

Feedback and signup functions validate request payloads with schemas. Report submissions validate category, email and message, drop honeypot submissions and use atomic database-backed limits: report/feedback 3 per email and 50 total per 10 minutes; newsletter 3 per email and 25 total per hour; beta 3 per email and 25 total per day. Rate-limit state stores HMACed email keys, expires after one day and has scheduled cleanup in the local migration. Feedback/report submission IDs are unique and sender-scoped. Reports are saved before email delivery; failure is recorded and the visitor still receives a receipt. The inbox is `joshua.ansah@cediwise.app` unless overridden. Newsletter unsubscribe uses a signed token. SMS import requires a Supabase bearer token or user webhook credential, validates data and deduplicates. The new limiter protections are source-implemented but inactive until the intentionally unapplied migration is authorized and applied.

## 6. Loading, empty, success, error, offline

Forms can report submission state/results; services require network and often provider/database availability. Download/changelog depend on populated release metadata and a valid target object. Import depends on auth, current schema and server secret. Exact deployed responses and anti-abuse behavior were not probed in this audit.

## 7. Dependencies

Depends on Supabase service-role configuration, RLS bypass paths, Resend, Google Directory, release metadata/object storage, web deployment, SMS schema/RPC/HMAC secret and client auth. Provider quotas and policy are external.

## 8. Functional limitations and confusing flows

Different endpoints have separate validation/auth contracts and operational owners. Public signup abuse/rate limits and email consent/unsubscribe guarantees are not established. The MoMo endpoint is an API contract rather than a user-facing website workflow. A service-role function export can be callable if framework exposure rules permit; exact reachability must be verified.

## 9. Defects and failure modes

- **Confirmed source security defect:** src/serverFns/feedback.functions.ts exports listFeedback using privileged service-role reads without a visible authorization guard. It returns private feedback data; actual endpoint exposure/callability is **Needs Validation**.
- **Needs Validation:** newsletter deliverability/consent, beta group abuse protection, download URL correctness, SMS secret/migration state, and rate limiting.
- **Needs Validation (report form):** the recipient spelling (`josua.` versus the site's `joshua.ansah@`), production Resend delivery, and applying the migration to the remote project. The report rate limit checks and inserts in separate steps, so a burst of concurrent requests can overshoot it slightly; there is no per-IP limit or CAPTCHA, and the site-wide cap can be used to block honest reports during a flood.
- No provider delivery failure was reproduced.

**A1 follow-up (2026-12-01; source rechecked 2026-12-05):** The public web `listFeedback` server-function export and its service-role read were removed after confirming the dashboard uses a separate admin-guarded action. Current source still exposes only the public `submitFeedback` server function from this module; the previous production-build registration check was not repeated today. Production deployment and live endpoint behavior have not been checked.

## 10. Performance, accessibility, security, testability

Service-role code must be kept server-only and individually authorized; build/route exposure should be verified for listFeedback. Minimize feedback PII and logs. Validate form labels, keyboard submission and accessible status announcements. Endpoint schemas can be contract-tested; provider mocks and rate-limit tests were not run. Download and changelog payload sizes were not measured.

## 11. Missing capabilities and requirements to confirm

**Confirmed owner requirement (2026-10-28):** Every privileged action is admin-only; public input/submission endpoints follow separate public contracts. Still to confirm: response SLAs, email consent/unsubscribe semantics, upload/download retention, public rate limits, and which feedback fields administrators need to read.

## 12. Proposed improvements

- **Quick wins:** Remove or authorize the unguarded service-role feedback-list path; ensure public server functions expose only intended actions.
- **Medium effort:** Add endpoint-specific rate limits, abuse controls and provider-failure observability; test schemas/auth and empty release data.
- **Substantial:** Establish a reviewed public API gateway contract with consistent authentication, privacy, throttling and operational ownership.

## Source map

cediwise-web-official/src/serverFns/feedback.functions.ts; report.functions.ts; server/lib/reports.ts; src/lib/websiteReport.ts; src/routes/report.tsx; supabase/migrations/20261124120000_website_reports.sql; newsletter.functions.ts; beta.functions.ts; changelog.functions.ts; server/api/; server/lib/sms-import/; docs/audits/SECURITY_AUDIT.md.

## Local verification addendum — 2026-12-11

- **Verified in the in-app browser:** home, feedback, report, contact and changelog routes render. Feedback/report forms expose required fields and disabled/ready states; contact is a three-step guided flow. No submission or newsletter signup was made.
- **Verified in the local admin dashboard:** Reports displays six existing local QA rows and a failed-email banner for one row. The data is clearly synthetic QA content; no status was changed.
- **Database evidence:** `supabase migration list --local` targeted `127.0.0.1:54322` and listed `20261201143000` as applied. This establishes local migration state only.
- **Tests:** public service unit tests passed, 4 files / 27 tests (`publicRateLimit`, `reports`, `newsletter`, `beta`); dashboard report action tests passed, 1 file / 8 tests.
- **Still partial:** receipt success/retry through a real local submission, local persistence/recovery integration behavior, newsletter/provider delivery, hosted migration and deployment remain unverified. No external message was sent.

