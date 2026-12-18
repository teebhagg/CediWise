# CW-ADM-01 execution log

## Ledger

| ID | Item | Status | Platform | Evidence path | Date |
| --- | --- | --- | --- | --- | --- |
| A1 | Per-action authorization | Partial | Local source and dashboard tests | `../../audits/SECURITY_AUDIT.md` | 2026-12-05 |
| B1 | Bounded user-directory queries | Partial | Local UI, pgTAP and unit tests | Local migration `20261211161700`; Users pages 2–3 | 2026-12-11 |
| C1 | Support-case workflow | Partial | Local UI, pgTAP and unit tests | Local `/support-cases` empty/validation state | 2026-12-11 |
| R1 | Privileged action denial and reachability | Partial | Local source and mocked tests | `../expense-management/CODEX_HANDOFF.md` | 2026-12-05 |

### Section 6 rank 1 authorization recheck — Partial (2026-12-05)

- Expo check: Not applicable; no mobile/device test was run.
- Did: Inventoried all 19 dashboard `"use server"` modules and confirmed admin checks precede service-role access in the current source.
- Changed files: `cediwise-dashboard/lib/actions/privileged-config-authorization.test.ts`; scoped audit/state documentation.
- Tests: Dashboard authorization selection, 9 files / 105 tests passed.
- Device / database evidence: None collected.
- Not verified: Deployed Server Action exposure, live unauthorized invocation, browser behavior, database and provider state.
- Left over / cleanup: None.

### Local dashboard sign-in and data-load check — Partial (2026-12-05 23:37 UTC)

- Created and signed in with the synthetic `admin.local@example.test` account against the local Supabase stack only (`127.0.0.1:54321`; DB `127.0.0.1:54322`). A read-only local SQL check confirmed its `admin_users.role = 'admin'`; the Next dev process URL hosts were also confirmed as `127.0.0.1:54321`.
- Expected: dashboard overview renders after admin sign-in. Actual: the dashboard shell loaded at `http://127.0.0.1:3000/`, then displayed “Something went wrong.” Retrying reproduced the same state. Next logs recorded `Unauthorized` at `requireAdminActionUser` for dashboard alerts and data loaders, plus `AuthApiError: Database error finding users` from the admin Auth list call.
- Isolation: a direct service-role lookup of the seeded admin row through local PostgREST returned it successfully; the local Auth admin list endpoint returned HTTP 500 with `Database error finding users`. Recent local Auth container logs had no matching diagnostic lines. The dashboard remained bound to localhost; no remote project was queried or written.
- Screenshot: captured in the browser tool output for this session. No screenshot file was written to the repository.
- Outcome: login is confirmed, but dashboard data rendering and the request-context mismatch are unresolved. No source fix was attempted because the failure boundary remains unlocated. Rank 1 stays Partial; do not report the dashboard as complete.

### Phase 4 local users and support workflow check — Partial (2026-12-11)

- **Users UI:** In-app browser verified page 2 as rows 21–40 of 46 and page 3 as rows 41–46 of 46, with distinct rows and Next disabled on the final page. This reproduces the NULL `created_at` cursor case and confirms the local fix.
- **B1 tests/database:** Local-only cursor migration `20261211161700` applied. Rollback-only pgTAP passed 14/14; dashboard user-directory tests passed. Synthetic null-date rows were rolled back.
- **Support Cases UI:** In the in-app browser, a previously seeded synthetic website-report case is visible as `resolved`; loading history shows both the case-opened event and the status-change event. Local Docker contains the matching synthetic row. Assignee-change flow and non-admin live denial remain unverified.
- **C1 tests/database/UI:** Rollback-only support workflow pgTAP passed 25/25; support action/auth tests passed 56/56. The in-app dashboard shows the saved synthetic report-linked case as resolved with both creation and status-change history entries.
- **A1 boundary:** Prior source authorization suites passed, but signed-out/non-admin live invocation and hosted reachability remain unverified.
- **Environment boundary:** At discovery, dashboard `.env.local` pointed at hosted Supabase; the first server's effective target was not proven. I replaced only the Supabase URL/key entries with local values, preserved provider settings, and restarted Next.js from `.env.local`. Fresh in-app browser requests now load under `admin.local@example.test`; the local database contains the exact synthetic case and history. No hosted audit query or cleanup was attempted, so I cannot rule out whether the first server also contacted the hosted project.
- **Result:** B1 and C1 stay Partial until remaining integration/authorization cases and independent review are recorded. The saved case verifies the core local UI journey, not the full case workflow.
