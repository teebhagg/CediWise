# CW-ADM-01 — Admin operations, users, analytics, and support

**Last reviewed:** 2026-12-11
**Evidence status:** Scoped source inventory found per-action admin guards across all 19 dashboard `"use server"` modules. Local users pagination was verified through pages 2–3 with the null-date cursor migration; support workflows passed rollback-only SQL tests and action tests. Successful support-case UI persistence, non-admin live denial and hosted exposure remain unverified.
**Reports inbox addition last reviewed:** 2026-11-24. Verified locally against a Docker Supabase stack: list, filters, failed-email banner, status change, detail dialog, and signed-out redirect. Not verified in production.

## 1. Purpose and problem solved

Provides administrators with overview metrics, user lookup/support and operational monitoring for the CediWise product.

## 2. Target user and expected outcome

Administrators responsible for service operations and support. Expected outcome: inspect aggregate service/product activity, find a user's account and respond to support needs without exposing data to ordinary users.

## 3. Current capabilities and journey

Dashboard overview and analytics present registrations, user/profile and learning/subscription summaries. User list/detail supports local filtering, profile edits and inspection of app version/activity/push information. Feedback and lesson-feedback routes support triage. Monitoring and settings provide operational views. Layout checks administrator identity before rendering dashboard pages. The Reports page (sidebar "Reports") lists website "Report an issue" submissions with search, status, category and email-status filters, a detail dialog with a reply-by-email link, and a status select (open / in review / resolved). A banner counts reports whose team email failed and links to them. Reports are read and updated only through admin-guarded server actions.

## 4. Screens, components, hooks, state, services, persistence

- Routes: cediwise-dashboard/app/(dashboard)/page.tsx; analytics/, users/, feedback/, reports/, notifications/, monitoring/, settings/, subscriptions/.
- Actions: lib/actions/dashboard.ts, users.ts, feedback.ts, lesson-feedback.ts, subscriptions.ts, dashboard-alerts.ts, reports.ts (`listWebsiteReports`, `updateWebsiteReportStatus`; both call `requireAdminUser()`). Constants: lib/reports/constants.ts.
- Client/server: Next.js server actions, Supabase user/admin clients; service-role client in lib/supabase/admin.ts.
- Data: profiles, auth users, subscriptions, activity, learning/progress, feedback and push device tables, plus `website_reports` (service-role access only).

## 5. Business rules, validation, calculations, edge cases

The user directory now uses a local service-role-only keyset RPC, stable `(created_at, id)` ordering, filters and bounded result pages; empty stale cursors recover to the first page. The migration has not been applied or exercised against PostgreSQL, and the query plan still needs realistic-volume review. Support cases now have fixed status/priority/reason codes, admin action paths, assignees, append-only audit events, retry-stable creation keys, server-side masked emails, and a scheduled 12-month post-closure purge. Deleting a linked account/source unlinks it and preserves case history until retention expiry; historical actor/assignee UUIDs can remain in audit event JSON until purge. The migration has not been applied or exercised against PostgreSQL. Dashboard actions aggregate records with service role. The page layout guard does not automatically protect each callable server action.

## 6. Loading, empty, success, error, offline

Routes include loading/error components for some dashboard views. Actions return data/error outcomes, but no live auth/session, large dataset or provider failure was exercised. Dashboard depends on network and service-role credentials; no offline mode is evident.

## 7. Dependencies

Depends on Supabase Auth/admin APIs, service-role secrets, database schema/RLS bypass, administrator identity configuration and dashboard deployment. Feedback and subscription features provide operational data.

## 8. Functional limitations and confusing flows

The Reports page has no per-report audit trail: status changes record no actor or time. Report pages are capped at 100 rows per page. Dashboard user filtering is constrained by its 1,000-row materialization cap. Some metrics may not convey freshness or partial query failure. Page-level authorization and action-level authorization are separate trust boundaries.

## 9. Defects and failure modes

- **Locally addressed, not runtime-verified:** privileged dashboard actions check administrator identity at the action boundary through `lib/admin-action-auth.ts` or a local guard. The 2026-12-05 scoped review inventoried all 19 `"use server"` modules; focused auth suites passed 105/105 tests. Live/test-environment reachability, deployed source and production exposure remain unverified.
- **Locally addressed, database-unverified:** the former 1,000-user cap is replaced in source by a server-side keyset query. Dataset performance and RPC behavior remain unmeasured in a database environment.
- **Locally addressed, database-unverified:** the support-case workflow records fixed-reason state changes, makes create retries idempotent, preserves case history after linked account/source deletion, and schedules a 12-month purge after closure; actual cron installation and retention execution are not verified.
- **Needs Validation:** actual unauthorized access/reachability, administrator identity claims, admin session expiry and production telemetry.

## 10. Performance, accessibility, security, testability

Service-role actions can bypass RLS, so each action needs server-side authentication and role checks. User profile pages expose personal information; audit access/logging and least privilege. B1 pagination/filtering and C1 audit/retention are implemented in local source, but database ACLs and pgTAP behavior need verification. Dashboard tables/forms need keyboard, screen-reader and responsive checks. Dashboard unit tests pass locally; browser and database checks remain open.

## 11. Missing capabilities and requirements to confirm

**Confirmed owner requirements (2026-10-28 and 2026-11-30):** Every privileged action is admin-only. Support case and event history retention is 12 months after closure; reason codes are fixed; no second-person approval is required because the founder is the only worker. Still to confirm: safe profile edit fields, support response-time expectations, export restrictions, data-freshness targets and expected dataset scale.

## 12. Proposed improvements

- **Quick wins:** Add per-action authorization to every service-role read/write and log admin actor/context for changes.
- **Medium effort:** Move user filtering/pagination into bounded server queries and add auth-negative tests for every action family.
- **Substantial:** Implement admin-only operations with audited support workflows and privacy-safe analytics.

## Source map

cediwise-dashboard/app/(dashboard)/layout.tsx; app/(dashboard)/reports/; lib/actions/reports.ts; lib/reports/constants.ts; lib/actions/dashboard.ts; users.ts; feedback.ts; lesson-feedback.ts; lib/supabase/admin.ts; docs/audits/SECURITY_AUDIT.md.

