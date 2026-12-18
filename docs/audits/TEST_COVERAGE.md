# Test coverage audit

**Last reviewed:** 2026-10-27  
**Method:** Test/spec inventory plus execution of the mobile, public website and dashboard unit suites. Coverage reports were not generated. The current working tree was dirty during the run.

## Inventory

The inspected working tree contains **106 test/spec files** by filename count, including 92 in the app and Supabase areas below and 14 in other project paths:

| Area | Files | Test runner / command in package manifest | Observed coverage areas |
| --- | ---: | --- | --- |
| Mobile app | 81 | Jest; `npm test` and `npm run test:coverage` | Calculators, budget helpers/store/sync, auth/logout races, literacy/progress, SMS hook/client/parser/queue and notification/update utilities |
| Public website | 6 | Vitest; `npm test` | Ghana tax, SMS parser/category rules, structured import routing/schema and newsletter logic |
| Admin dashboard | 4 | Vitest; `npm test` | Admin auth, user utilities/actions and selected UI components |
| Supabase functions | 1 | Deno test file present; no root test script discovered | Shared AI suggestion normalization |
| Other project paths | 14 | Varies | Not included in the app-specific runner checks below |

Counts include the current modified/untracked working tree and may change as files move. They count files, not individual test cases or code coverage.

## Stronger-covered areas

- Pure salary/budget calculations and many budget planning/reconciliation helpers have focused mobile tests.
- Budget store batch/logout behavior and selected queue/retry helpers are covered.
- `utils/__tests__/budgetSync.batch.test.ts` covers the budget flush-until-selected-IDs wrapper. No matching SME sync wrapper test or overlapping SME flush test was found. Budget and SME share the bounded wait-loop shape but differ in flush serialization and analytics.
- SMS hook orchestration, parser, candidate filtering, preview formatting, no-raw structured requests, queue-pausing wrapper logic, structured category selection and request-schema bounds have targeted tests. Native Kotlin queue migration and database RPC behavior remain outside these unit tests.
- Website tax and newsletter logic and dashboard auth/users have focused suites.

## Executed local checks

| Area | Command and setup | Result |
| --- | --- | --- |
| Mobile, pre-follow-up baseline | `npm test -- --runInBand` with test `.invalid` endpoint and mocked `fetch` | 78/79 suites passed; 754/756 tests passed. Four SMS-client cases required a configured test URL; two formatter assertions were stale. These findings were addressed after this baseline; see the complete follow-up result below. |
| Mobile, scoped follow-up | SMS import hook, client, Android queue wrapper, candidate builder, expense preview, SMS filters and notification formatter Jest suites; `fetch` is mocked and Jest supplies an `.invalid` URL | 7/7 suites and 42/42 tests passed. No endpoint was contacted. |
| Mobile, complete follow-up | `npx jest --runInBand` | 80/80 suites and 762/762 tests passed. |
| Public website, pre-follow-up baseline | `npm test` | 4/4 files and 42/42 tests passed; Vitest printed a Vite shutdown timeout but exited 0. |
| Public website, scoped SMS follow-up | SMS import files within the full Vitest run | 4/4 files and 39/39 tests passed with no shutdown timeout. |
| Public website, complete follow-up | `npm test` / `vitest run` | 6/6 files and 50/50 tests passed with no shutdown timeout. |
| Dashboard, pre-authorization-test baseline | `npm test` | 4/4 files and 18/18 tests passed; that baseline contained no Server Action authorization tests. See the 2026-12-05 follow-up below. |
| Dashboard, authorization follow-up (2026-12-05) | Nine focused authorization suites, including exported-action denial checks | 9/9 files and 105/105 tests passed. These are mocked local tests; deployed action reachability was not tested. |

These commands exercised local unit tests only. No live database, provider, app server, or device was contacted. The mobile result uses an `.invalid` URL and mocked `fetch`; it does not verify a deployed endpoint.

## TypeScript and lint checks

- `npx tsc --noEmit --incremental false`: dashboard passes; mobile and web fail with multiple errors in the current working tree. The current mobile run has no diagnostics in the changed SMS files; unrelated screens/hooks still fail. The web run reports missing Vitest globals in tests plus unrelated source errors.
- Full `npm run lint` previously exited 0 for mobile with 11 warnings. The follow-up SMS-scoped lint exits 0 with no warnings; the previously reported SMS UI/lifecycle dependency warnings are fixed.
- Dashboard lint fails with 4 errors and 7 warnings.
- Web lint fails with 125 errors and 2 warnings. The default lint command also traverses generated `.output` files, in addition to source/config errors.
- These checks include staged, modified and untracked user work; compare each finding with a clean base before attributing it to a particular change.

## Gaps and release risks

- No conventional browser/device end-to-end suite was found. The public website Vitest config covers unit suites, not device behavior; manual simulator/device evidence should be recorded separately.
- No database-backed test suite was found for RLS isolation, migration ordering, triggers, RPC invariants, subscription webhooks or SMS import idempotency.
- Budget/SME queue parity is not tested. Before consolidating queue mechanics, cover ordering and tie-breaking, retry metadata, partial failures, selected-ID completion, per-user isolation, logout cleanup, and overlapping flushes. Budget flushes serialize per user; the inspected SME flush path does not show an equivalent guard.
- Android Kotlin receiver/worker, iOS handoff, OS permission revocation, notification delivery and store artifacts need native/device checks.
- Edge Function auth, quotas, provider timeout/fallback, cron authorization and live provider contracts need isolated function/integration tests.
- Cross-app salary/tax consistency is not tested as one shared fixture contract; current 2025 literacy and 2026 primary engines should be reconciled.
- No full coverage report was reviewed, so no percentage or assertion of line/branch coverage is available.

## Useful commands for broader validation

- Mobile: `cd cediwise-mobile-app && npm test -- --runInBand`
- Website: `cd cediwise-web-official && npm test`
- Dashboard: `cd cediwise-dashboard && npm test`
- Supabase Edge: follow the Deno test convention for the individual function/shared module; no repository-level command was found.

Run the relevant suites before code changes are released; a passing unit suite does not verify migrations, provider state, deployment or device behavior.
