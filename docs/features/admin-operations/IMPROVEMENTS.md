# CW-ADM-01 — Admin operations improvements

**Last reviewed:** 2026-11-25  
**Evidence basis:** `docs/features/admin-operations/CURRENT_STATE.md`; `cediwise-dashboard/app/(dashboard)/layout.tsx`, `lib/actions/dashboard.ts`, `users.ts`, `feedback.ts`, `lesson-feedback.ts`, `subscriptions.ts`, `lib/supabase/admin.ts`. Production reachability and role assignment were not tested.

**Confirmed grill-me decision (2026-10-28):** Every privileged action is admin-only. This policy decision does not verify that current local or deployed actions enforce it.

## A. Fix existing defects

### A1. Authorize every privileged server action at the action boundary — P1

- **Evidence:** **Verified source gap:** multiple actions using service-role access lack local `requireAdminUser()` checks, including reviewed paths in `lib/actions/dashboard.ts` and `users.ts`; a page-layout guard is not an action guard. Unauthorized reachability is **Needs Validation**. Source path: `cediwise-dashboard/lib/actions/users.ts`.
- **User benefit:** Protects user, feedback and operational data even when an action is invoked outside its visible page.
- **Approach:** Require verified administrator identity inside every privileged action (or a mandatory server-only wrapper); log actor/action/target for sensitive writes. Do not grant support or other non-admin roles access to these actions.
- **Complexity:** M.
- **Dependencies:** Auth claims/allowlist, service-role client and all dashboard action modules.
- **Risks:** Admin-only access limits delegated support workflows; any future exception needs a separate explicit policy and narrowly scoped action. Fail closed when admin identity is missing or invalid.
- **Test strategy:** Parameterized anonymous, ordinary-user, non-admin-staff and admin tests for every action family; verify framework-callable actions and service-role paths.
- **Priority:** P1; escalate to P0 if the action is reachable without verified administrator identity.

## B. Refine existing capabilities and workflows

### B1. Move user filtering and pagination into bounded server queries — P2

- **Evidence:** **Verified limitation:** `lib/actions/users.ts` materializes up to 1,000 users before local filtering/pagination; larger datasets may be incomplete. Runtime impact is not measured. Source path: `cediwise-dashboard/lib/actions/users.ts`.
- **User benefit:** Administrators can find the correct account reliably as the user base grows, with shorter response payloads.
- **Approach:** Add server-side cursor pagination, explicit sort order and filters; return counts only where the query supports them accurately.
- **Complexity:** M.
- **Dependencies:** Supabase query/index support, user search contract and table UI.
- **Risks:** Pagination can skip/duplicate rows under concurrent changes; use stable sort keys and cursors.
- **Test strategy:** Query tests with >1,000 records, duplicate sort values, changed rows between pages and authorization scoping.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Add auditable support case workflows for administrators — P2

- **Evidence:** **Needs Validation:** current routes cover user lookup, feedback and monitoring, but a coherent case owner/priority/history contract was not established in the reviewed dashboard paths. Relevant source: `cediwise-dashboard/lib/actions/users.ts`.
- **User benefit:** Reduces repeated investigation and limits exposure to the minimum data needed to resolve a user issue.
- **Approach:** Link a case to an authorized user/feedback record, with assignee, status, reasoned changes and audit history; keep every privileged case action admin-only and mask sensitive fields by default.
- **Complexity:** L.
- **Dependencies:** Admin identity, support process, audit retention and privacy policy.
- **Risks:** Case notes can accumulate sensitive data; define access, retention and redaction rules.
- **Test strategy:** Role permission matrix, audit immutability, ownership and data-minimization tests; keyboard/screen-reader review for tables and case actions.
- **Priority:** P2.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### D1. Prefer a structural guard over per-action review

- **Alternative:** One `adminAction()` wrapper plus a lint rule that rejects exported actions in `cediwise-dashboard/lib/actions/` that do not use it. Use admin RLS policies with the user session for reads where possible, limiting the service-role client to writes that need it.

### D2. Defer the case workflow

- **Downside of C1:** A full case-management system (L) is heavy for current support volume, which was not measured.
- **Alternative:** Add status and assignee fields to existing feedback/report rows first; build case workflows only when volume justifies it.

## Requirements to resolve

- Which actions need a reason, audit event or second-person approval?
- What response-time and data-freshness expectations apply to support and operations?

