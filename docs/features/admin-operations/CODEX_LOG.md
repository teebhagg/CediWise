# CW-ADM-01 execution log

## Ledger

| ID | Item | Status | Platform | Evidence path | Date |
| --- | --- | --- | --- | --- | --- |
| A1 | Per-action authorization | Partial | Local source and dashboard tests | `../../audits/SECURITY_AUDIT.md` | 2026-12-05 |
| B1 | Bounded user-directory queries | Not run in this section 6 pass | — | — | 2026-12-05 |
| C1 | Support-case workflow | Not run in this section 6 pass | — | — | 2026-12-05 |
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
