# CW-ADM-02 execution log

## Ledger

| ID | Item | Status | Platform | Evidence path | Date |
| --- | --- | --- | --- | --- | --- |
| A1 | Guard privileged content and tax actions | Partial | Local source and dashboard tests | `../../audits/SECURITY_AUDIT.md` | 2026-12-05 |
| B1 | Tax provenance and effective dates | Partial | Local UI, focused tests and source reachability check | `/tax-config`; `tax-source-preview` local function | 2026-12-11 |
| C1 | Staged publication and rollback | Not run in this section 6 pass | — | — | 2026-12-05 |
| R1 | Privileged action denial and reachability | Partial | Local source and mocked tests | `../expense-management/CODEX_HANDOFF.md` | 2026-12-05 |

### Section 6 rank 1 authorization recheck — Partial (2026-12-05)

- Expo check: Not applicable; no mobile/device test was run.
- Did: Rechecked lesson, progress, T-Bill, tax-config, app-version, remote-flag and literacy-content action guards.
- Changed files: `cediwise-dashboard/lib/actions/privileged-config-authorization.test.ts`; scoped audit/state documentation.
- Tests: Dashboard authorization selection, 9 files / 105 tests passed.
- Device / database evidence: None collected.
- Not verified: Deployed action exposure, hosted identity and database behavior, authenticated browser workflow.
- Left over / cleanup: None.

### Phase 4 local provenance preview check — Partial (2026-12-11)

- **UI:** `/tax-config` loaded with the active Ghana 2026 row and source/effective-date/version fields. With the local Edge Function runtime started, “Fetch latest official rules” reaches SSNIT but fails parsing its HTTP response (`invalid HTTP header parsed`); no draft was saved and no tax rule was changed.
- **Network diagnosis:** The earlier `name resolution failed` came from the local Edge Function runtime not being available. Once started, it reaches the official SSNIT host, whose response includes obsolete folded header lines rejected by the runtime's HTTP parser. A WordPress REST endpoint linked from the SSNIT page returned 401; no authentication attempt or bypass was made. This blocks the current fixed-source scraper path, not source trust or rule correctness.
- **Tests:** Tax source action/parser/preview focused tests passed 15/15; dashboard TypeScript passed. A read-only details-view interaction was inconclusive because the UI opened the editor again; provenance in the detail viewer remains unverified.
- **Policy-copy fix:** The dashboard had claimed offline estimates stop after 30 days, contradicting the approved indefinite last-valid-rule cache. The message now reflects the current mobile behavior and first-run fallback; this was checked in the local UI after the source preview retry.
- **Database:** Local migration ledger includes the tax provenance migration. Hosted state was not checked.
- **Environment boundary:** At discovery, `.env.local` pointed at hosted Supabase. I replaced only the Supabase URL/key entries with local values and restarted Next.js from that file. The current UI and preview call use the local dashboard/function and retrieve only public source content. The initial server's effective target remains unproven. No hosted audit query or rule write was attempted.
- **Decision boundary:** A2 remains blocked as previously directed pending official rule/effective-date decisions. No financial rule was edited; the SSNIT header incompatibility and GRA/SSNIT draft-preview completion remain open.
