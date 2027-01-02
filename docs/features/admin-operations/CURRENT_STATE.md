# CW-ADM-01 — Admin operations, users, analytics, and support

**Last reviewed:** 2027-01-02
**Evidence status:** The dashboard ran locally against the configured `127.0.0.1:54321` Supabase endpoint. An existing authenticated browser session opened the dashboard and Users page; a request without cookies to `/users` returned a 307 redirect to `/login`. Dashboard Vitest passed 218 tests, TypeScript passed, and the rollback-only local pagination suite passed 14 assertions. The local migration ledger contains versions `20261130120112` and `20261130120216`. A newly created synthetic local non-admin authenticated through local Supabase and received a 307 redirect to `/login?error=unauthorized` when requesting `/users`. An anonymous call to `admin_list_users_page` returned 401 / `42501` with no data. On 2026-12-20, fresh password sign-ins for synthetic admin and non-admin accounts succeeded locally. The admin received HTTP 200 from `/users` and its `listUsersWithProfiles` server action. The non-admin received a 307 redirect to `/login?error=unauthorized` and the action returned HTTP 500 with an unauthorized error. The anonymous call to the same action also returned HTTP 500 with an unauthorized error and no user list. Live authorization across other server-action families and hosted behavior remain unverified.

**Local baseline gap:** 13 repository migration versions were absent from the local ledger on 2026-12-20. The local Auth API returned 34 users while the directory returned 54; the database has 20 fixture rows with a null Auth instance ID, all absent from the Auth API response. Production impact remains unverified. No migrations were applied during this check.

**Hosted read-only checks, 2026-12-20:** The production Supabase project identified by the mobile production configuration contains all 13 versions missing from the local ledger, as well as the user-pagination and support-case migration versions. Ledger entries alone do not establish runtime behavior or migration contents. The three checked admin RPCs (`admin_create_support_case`, `admin_update_support_case`, and `admin_list_users_page`) grant execution to `service_role`, not `anon` or `authenticated`. RLS is enabled on `support_cases` and `support_case_events`; those roles lack SELECT while `service_role` has it. The Vercel `cedi-wise` production deployment was ready at commit `aaa08cc11b369e8459c0b6fe01a6dbec40f8c328`, and a signed-out request to `/users` redirected to `/login`. The dashboard's configured Supabase target and authenticated hosted authorization were not verified.

**Critical local finding and remediation, 2026-12-20:** Before the local fix, a signed-out request to `/users/[id]` for a synthetic account returned a 307 redirect whose response body contained that account's email. A signed-out React Server Component request returned HTTP 200 and included the same synthetic email in rendered content. A non-admin session also received the synthetic email in both response forms. The user-detail and learning-data pages now verify admin identity before creating their service-role clients; the cached Auth-user helper used directly by the dashboard home page also verifies admin identity. After the page fix, local anonymous and non-admin HTTP and RSC requests for a different synthetic account did not contain that account's email; the admin requests did. The RSC transport can still return HTTP 200 for unauthorized requests, so status alone is not proof of denial. Production exposure has not been tested or established, and these local changes have not been deployed. The hosted login JavaScript publicly references the same production Supabase project as the mobile production configuration; server-side runtime configuration has not been independently verified.

**Authorization follow-up, 2026-12-20:** The local administrator check now requires an exact `admin_users.user_id` match and denies missing membership or lookup errors even if an environment allowlist matches. A local synthetic admin retained access; anonymous and synthetic non-admin calls to 32 read actions across 19 modules were denied (64 calls total). A separate signed-in synthetic non-admin browser attempt displayed “You do not have admin access,” and `/users` redirected to login. Mutating-action and non-admin-staff live matrices remain incomplete. Independent source review found no new high or critical issue. Before deployment, verify the intended production administrator has a matching membership in the dashboard's actual database and establish a recovery procedure; otherwise this change can lock them out.

**Allowlist comparison, 2026-12-20:** Read-only comparison found the one production dashboard email allowlist entry matches one confirmed Auth user with an existing `admin_users` record in the production project referenced by both the hosted login bundle and current Vercel configuration. No production insert was needed or made. The one local email allowlist entry has no matching local Auth row, including rows omitted from the local Auth API; it cannot be migrated without a corresponding account. The current Vercel URL variable also targets preview/development, but deployed runtime targets and the production recovery procedure remain unverified.

**Directory follow-up, 2026-12-20:** The extended local rollback-only cursor suite passed 18 assertions, including reverse navigation and a synthetic insertion between page queries. Pagination migrations `20261130120112` and `20261211161700` are in the production ledger; this does not verify deployed runtime behavior. A read-only production aggregate found zero null-instance rows among 551 Auth rows, unlike the local fixtures; other eligibility differences remain unverified. The local table now uses cursor flags for navigation and displays returned row count instead of deriving ordinal ranges from a URL page number. Migration `20261220131000` corrects the directory's inactivity calculation; six inactivity assertions and all 18 cursor assertions passed with it inside rollback-only local transactions. It has not been applied or deployed. Announcement audience activity retains its existing device-first rule, so the two can differ. Real concurrent transactions, realistic-volume query plans and the changed table in an authenticated browser remain unverified.
**Support case pages, 2026-12-31 (local only, not deployed):** `/support-cases/[caseId]` shows the original message, emails sent from the case and internal notes, with a reply action. User profiles show a merged history of emails, SMS, feedback, website reports and cases (`lib/data/customer-timeline.ts`); feedback and reports are matched by email address. Notes are free text, admin-only and append-only. They are deleted with the case 12 months after closure, or sooner if the linked account is deleted. Migration `20261231120000` passed 17 pgTAP assertions, and the existing 38 support-case assertions still pass, on a throwaway stack.

**Customer inbox, 2026-12-31 (local only, not deployed):** `/inbox` lists customer emails with an unread count in the sidebar. Case pages show sent and received emails as one conversation, and customer profiles include received emails. See the admin-communications page for routing, retention and setup. Migration `20261231130000` passed 30 pgTAP assertions on a throwaway stack.

**Dashboard redesign and quick actions, 2027-01-02 (local only, not deployed):** No migration is needed.

- **Design:** colours, status tones and chart colours are tokens in `app/globals.css` for light and dark. `components/dashboard/navigation.ts` is the one list of pages behind the sidebar, breadcrumbs and search.
- **Quick actions:** `components/quick-actions/` is mounted once in the shell. Cmd/Ctrl+K or **New** finds a customer and opens a case, email or SMS from any page. Push links to the customer's profile. `findCustomers` (`lib/actions/customers.ts`) returns contact details and plan only.
- **Home:** waiting work (`lib/data/workload.ts`), the next cases to handle (`listSupportQueue`), unread emails, revenue and customer growth. A count that fails to load shows as unavailable, not zero.
- **Support cases:** the list now opens on open cases, with views for unassigned, yours, waiting, resolved and closed. **Take case** (`takeSupportCase`) assigns the signed-in admin and starts an open case. It refuses a case that another admin already has. `admin_take_support_case` checks this while holding the row lock, so only one of two admins taking a case together gets it (migration `20270103100000`).
- **Opening a case:** `OpenCaseDialog` can assign it and add a first note. If only the note fails, it says the case is open and does not offer to open it again.
- **Users:** one-click groups (setup not finished, on a trial, quiet for 30 days, on an old version) and per-row actions. Dates across the dashboard use Ghana time.
- **Analytics:** the former "New Users" card added up daily active people, so it is now called "Daily visits". Days without a weekly or monthly reading are no longer drawn as zero.
- **Evidence:** unit tests, type check and production build pass locally. Pages were viewed against a throwaway Supabase stack in light, dark and at 375px. Analytics and Monitoring were viewed with made-up data. Sending email or SMS was not exercised.
- **Known:** under heavy parallel load, some pages log React hydration error 418 and redraw in the browser. The previous version did this more often (50 of 110 loads, now 18 of 110).

**Reports inbox addition last reviewed:** 2026-11-24. Verified locally against a Docker Supabase stack: list, filters, failed-email banner, status change, detail dialog, and signed-out redirect. Not verified in production.

## 1. Purpose and problem solved

Provides administrators with overview metrics, user lookup/support and operational monitoring for the CediWise product.

## 2. Target user and expected outcome

Administrators responsible for service operations and support. Expected outcome: inspect aggregate service/product activity, find a user's account and respond to support needs without exposing data to ordinary users.

## 3. Current capabilities and journey

Dashboard overview and analytics present registrations, user/profile and learning/subscription summaries. User list/detail supports local filtering, profile edits and inspection of app version/activity/push information. Feedback and lesson-feedback routes support triage. Monitoring and settings provide operational views. Layout checks administrator identity before rendering dashboard pages. The Reports page (sidebar "Reports") lists website "Report an issue" submissions with search, status, category and email-status filters, a detail dialog with a reply-by-email link, and a status select (open / in review / resolved). A banner counts reports whose team email failed and links to them. Reports are read and updated only through admin-guarded server actions.

## 4. Screens, components, hooks, state, services, persistence

- Routes: cediwise-dashboard/app/(dashboard)/page.tsx; analytics/, users/, feedback/, reports/, notifications/, monitoring/, settings/, subscriptions/, support-cases/, inbox/.
- Actions: lib/actions/dashboard.ts, users.ts, feedback.ts, lesson-feedback.ts, subscriptions.ts, dashboard-alerts.ts, support-cases.ts, inbox.ts, customers.ts, reports.ts (`listWebsiteReports`, `updateWebsiteReportStatus`; both call `requireAdminUser()`). Constants: lib/reports/constants.ts.
- Client/server: Next.js server actions, Supabase user/admin clients; service-role client in lib/supabase/admin.ts.
- Data: profiles, auth users, subscriptions, activity, learning/progress, feedback and push device tables, plus `website_reports` (service-role access only).

## 5. Business rules, validation, calculations, edge cases

The user directory now uses a local service-role-only keyset RPC, stable `(created_at, id)` ordering, filters and bounded result pages; empty stale cursors recover to the first page. The prior pagination migration is in the local ledger and its rollback-only suite passed on 2026-12-20. A rollback-only 10,000-user run against that applied function returned a 20-row page in 36.312 ms with 11,303 shared-buffer hits. A representative local `EXPLAIN ANALYZE` at 10,055 total Auth users showed a sequential Auth scan, 10,055 indexed lateral device lookups, materialization of 10,000 matching rows, a top-N sort to fetch 21, and another scan to calculate total count; it took 25.206 ms and 10,238 shared-buffer hits. This synthetic scale does not establish production sizing. The proposed latest-activity migration is not applied. Support cases have fixed status/priority/reason codes, admin action paths, assignees, append-only audit events, retry-stable creation keys, server-side masked emails, and a daily 12-month post-closure purge. Local migrations `20261220170000` and `20261220180000` are applied and recorded. Their support-case suites passed 30/30 and 38/38 assertions. Local concurrent checks verified same-key duplicate updates produce one audit event and distinct-key status/priority updates both persist. Case history loads in bounded keyset pages of 50 events with timestamp precision preserved. A synthetic local case was created and updated through the authenticated dashboard; its status and audit history survived reload. The local cron schedule is registered for 03:00 daily; scheduled execution was not observed. Read-only production checks from earlier on 2026-12-20 found both C1 migrations absent, the update RPC without request-key support, and no update-request table. No hosted changes were made. Dashboard actions aggregate records with service role. The page layout guard does not automatically protect each callable server action.

## 6. Loading, empty, success, error, offline

Routes include loading/error components for some dashboard views. Actions return data/error outcomes, but no live auth/session, large dataset or provider failure was exercised. Dashboard depends on network and service-role credentials; no offline mode is evident.

## 7. Dependencies

Depends on Supabase Auth/admin APIs, service-role secrets, database schema/RLS bypass, administrator identity configuration and dashboard deployment. Feedback and subscription features provide operational data.

## 8. Functional limitations and confusing flows

The Reports page has no per-report audit trail: status changes record no actor or time. Report pages are capped at 100 rows per page. User directory pagination is server-side, but its query materializes the full filtered population to compute totals. Some metrics may not convey freshness or partial query failure. Page-level authorization and action-level authorization are separate trust boundaries.

## 9. Defects and failure modes

- **Locally addressed, locally verified:** privileged dashboard actions check administrator identity at the action boundary through `lib/admin-action-auth.ts` or a local guard. The 2026-12-05 scoped review inventoried all 19 `"use server"` modules; focused auth suites passed 105/105 tests. Anonymous and signed-in non-admin local page/RPC denial passed; mutating-action live matrices, deployed source and production exposure remain unverified.
- **Locally addressed, locally measured:** the former 1,000-user cap is replaced in source by a server-side keyset query. A 10,000-user local rollback-only timing and representative nested SQL plan passed; production-volume behavior remains unverified.
- **Locally addressed, locally verified:** support-case migrations `20261220170000` and `20261220180000` are applied and recorded. Their pgTAP suites passed 30/30 and 38/38 assertions. Concurrent same-key update requests produced one update event and one request record; concurrent distinct-key status and priority changes both persisted. The local schedule is registered for 03:00 daily, but a scheduled run was not observed. The 50-event history uses stable keyset pagination with PostgreSQL timestamp precision retained. A synthetic local user case was created and updated through the authenticated dashboard; status and audit history persisted after reload. The 390px layout supports horizontal table scrolling to the update controls, and keyboard Tab reached a case status selector and Save change. Read-only production checks from 2026-12-20 found both C1 migrations absent and the previous update RPC/table state; no hosted changes were made. VoiceOver, actual scheduled retention execution and hosted behavior remain unverified.
- **Needs Validation:** actual unauthorized access/reachability, administrator identity claims, admin session expiry and production telemetry.

## 10. Performance, accessibility, security, testability

Service-role actions can bypass RLS, so each action needs server-side authentication and role checks. User profile pages expose personal information; audit access/logging and least privilege. B1 pagination/filtering and C1 audit/retention are implemented in local source. Both support-case forward migrations are applied locally; the 30- and 38-assertion suites passed. Dashboard tests pass (236); case-specific accessible names, history disclosure and keyset page loading have automated coverage. At 390px, horizontal table scrolling reaches the update controls; keyboard Tab reaches a case status selector and Save change. VoiceOver remains unverified. Read-only production queries found both C1 migrations absent and the prior update RPC/table state; no hosted changes were made.

## 11. Missing capabilities and requirements to confirm

**Confirmed owner requirements (2026-10-28 and 2026-11-30):** Every privileged action is admin-only. Support case and event history retention is 12 months after closure; reason codes are fixed; no second-person approval is required because the founder is the only worker. Still to confirm: safe profile edit fields, support response-time expectations, export restrictions, data-freshness targets and expected dataset scale.

## 12. Proposed improvements

- **Quick wins:** Add per-action authorization to every service-role read/write and log admin actor/context for changes.
- **Medium effort:** Move user filtering/pagination into bounded server queries and add auth-negative tests for every action family.
- **Substantial:** Implement admin-only operations with audited support workflows and privacy-safe analytics.

## Source map

cediwise-dashboard/app/(dashboard)/layout.tsx; app/(dashboard)/reports/; lib/actions/reports.ts; lib/reports/constants.ts; lib/actions/dashboard.ts; users.ts; feedback.ts; lesson-feedback.ts; lib/supabase/admin.ts; docs/audits/SECURITY_AUDIT.md.

