# CW-MOB-13 — MoMo transaction import

**Last reviewed:** 2026-12-05
**Evidence status:** Local source, CediWise Docker Supabase, focused automated checks, and Android emulator inbox scan/import paths were verified. The SMS status-constraint and raw-message minimization migrations are applied locally only. The SMS API used loopback endpoints; the remote Supabase project was not contacted. Automatic capture remains disabled by the release flag; Play approval and physical-device behavior remain unverified.

## 1. Purpose and problem solved

Reduces manual entry by identifying mobile-money messages and proposing budget transactions for user review or (when enabled) automatic insertion.

## 2. Target user and expected outcome

Users who receive MoMo payment messages and want those transactions represented in their budget. Expected outcome: import a correctly dated, categorized amount with duplicate protection and clear control over consent and automatic capture.

## 3. Current capabilities and journey

Profile route supports manual/historical import and Android tracking setup. Android source includes foreground parsing, SMS listener/reader, native background queue, catch-up, categorization and candidate review. iOS uses a user-created Shortcuts history handoff; it is not general inbox scanning. The web Nitro API accepts validated import candidates and persists them into budget transactions. **Confirmed product scope (2026-10-28):** offer Android Auto-add after release gates pass; keep iOS to user-triggered Shortcuts/manual import. Local source flags currently keep Android Auto-add disabled in the examined EAS profiles. User-reviewed imports remain a separate workflow.

## 4. Screens, components, hooks, services, persistence

- Screen: cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/profile/import-sms.tsx and profile tracking controls.
- Client: hooks/useSmsImport.ts; services/smsImportClient.ts; Android permission/reader/listener/queue helpers; iOS handoff and catch-up helpers; candidate/filter/preview/category helpers.
- Native: cediwise-mobile-app/native/momo-sms/ and Android configuration in app.json.
- API: cediwise-web-official/server/api/v1/sms-import.post.ts and server/lib/sms-import/.
- Tables/migrations: sms_import_logs, sms_webhook_credentials, budget_transactions; local migration sources include structured import, idempotency and retention changes.
- Integrations: Android SMS/WorkManager APIs, Supabase Auth, Nitro endpoint, local notifications; Apple Shortcuts is user configured.

## 5. Business rules, validation, calculations, edge cases

Source validates payload size/shape, sender/timestamp bounds, structured candidate fields, user authentication/webhook credentials, and deduplicates through stable identifiers. Category resolution uses event type/counterparty and the budget cycle covering the message date. A queue is paused/retained when fresh auth, a release gate or permissions are unavailable; explicit opt-out/logout/account change clear account-bound items. **Verified source path:** `disableTracking` calls `configureNativeMoMoCapture(false, null)`, which reaches the native queue store's not-ready path and removes queued `item:` records. That path does not delete saved budget transactions. The confirmed product requirement is to delete pending local messages immediately on opt-out and preserve already imported transactions. Raw message content is not intended to be transmitted on the structured Android path. Local source includes a 180-day purge function/schedule, but remote activation is unverified.

**Local source-policy fix (2026-11-17):** legacy SMS is parsed in memory; import logs store `NULL` for both `raw_message` and `sender`, and retain only `txId`/`reference` in `parsed` for reversal matching. The structured-candidate RPC stores no body or sender; a database trigger strips parser fields outside those two identifiers. Migrations `20261117120000_sms_import_raw_message_minimization.sql` and `20261117130000_sms_import_parsed_metadata_minimization.sql` were applied only to local CediWise Supabase. Aggregate preflight found zero import-log rows to scrub; validated database checks enforce the raw-body, sender, and parsed-metadata limits. Remote rows, migration state and purge activation remain unverified.

## 6. Loading, empty, success, error, offline

Source has candidate review, manual import, queued/pending items, permissions/setup checks and catch-up watermarks. Offline capture can be queued locally on Android; upload requires network and authentication. The opt-out path removes queue entries in source, but immediate deletion on an installed device was not exercised. READ_SMS revocation displayed the in-app disclosure; Android regranted access when requested, so manual denial and never-ask-again branches remain unverified. Background termination, delayed SMS, duplicate delivery to the native worker, retry after server rejection, queue encryption behavior across OS versions and iOS Shortcut execution were not exercised. The checked-in EAS profiles keep the live-import flag disabled.

## 7. Dependencies

Depends on notification and SMS permissions, Android native build integration, auth refresh, budget categories/cycles, server API deployment, webhook secret, database migrations/RPCs, and platform policy. iOS depends on the user's Shortcut configuration and foreground handoff. Auto-add also depends on the EAS feature gate.

## 8. Functional limitations and confusing flows

Automatic import is disabled by the checked-in development/preview/production profiles; users have manual/history routes, but release behavior may differ by installed artifact. **Confirmed product scope:** Android Auto-add follows its release gates; iOS remains limited to user-triggered Shortcuts/manual import. SMS permission approval and Play eligibility are external gates. Different import pathways may have different confirmation and duplicate semantics; full device exercise is required.

## 9. Defects and failure modes

- **Confirmed release gate:** eas.json sets EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT=false across the examined profiles, and the app feature flag hard-gates the live pathway. Product intent for Auto-add is confirmed after required release gates pass; the current disabled source setting is intentional until that evidence exists.
- **Local privacy invariant implemented; remote exposure Needs Validation:** the legacy handler stores neither sender nor SMS body, and persists only reversal identifiers from parser output. Validated database checks reject raw bodies, sender values and extra parsed fields. The local database had zero import-log rows before migration; remote migration/data and purge activation were not inspected.
- **Potential failure modes (Needs Validation):** permission revocation, missing remote RPC/migration, absent HMAC secret, background worker retries, old queued data, or OS scheduling can interrupt import.
- Historical project docs record production migration/secret gaps and source-only readiness findings; those dated claims were not refreshed against remote systems in this audit.

## 10. Performance, accessibility, security, testability

SMS content and account-linked transaction data are sensitive. Validate least-privilege permission, raw-body minimization, encryption/key lifecycle, HMAC rotation, log retention and deletion. Queue and upload behavior has platform-specific complexity; benchmark only on device. Permission dialogs and review screens require accessibility testing. Source-only behavior does not establish Play policy compliance or end-to-end test coverage.

## 11. Missing capabilities and requirements to confirm

Product scope is confirmed: Android Auto-add after release gates pass; iOS user-triggered Shortcuts/manual import only. Turning off Auto-add must immediately delete pending local messages and preserve already imported transactions. Do not retain raw SMS bodies after import; keep minimal import metadata for 180 days. The local allowlist now keeps provider, capture method, outcome/error, dedupe/transaction identifiers, and `txId`/`reference` for reversal matching. Still to define or validate: consent disclosure, remote cleanup/migration/purge state, supported Android versions/devices and regions, supported providers/message formats, category correction flow, import history/reversal, required policy approval, and release secrets.

## 12. Proposed improvements

- **Quick wins:** explain manual vs automatic import availability and why a permission/feature gate blocks it; show last successful capture/sync time.
- **Medium effort:** publish a release checklist for permissions, migration, secret and device verification; add failure telemetry without retaining message bodies; cover duplicate/retry/permission-revocation cases.
- **Substantial:** standardize platform adapters behind one reviewed candidate-and-consent contract, with explicit recovery and audit controls.

## 13. Free-tier import quota (local implementation, 2026-11-07)

- **Confirmed product rule:** Free allows up to 20 unique successful MoMo transaction imports per calendar month total. Up to 10 may be automatic; pasted and reviewed imports use any remaining part of the same 20-import allowance. Paid Budget/SME access, active trials and unexpired grace periods are unlimited.
- **Quota accounting:** duplicates, failed attempts, skipped messages, review-only candidates and reversal alerts do not consume an import. The database trigger serializes per-user quota reservations and includes recent in-flight attempts to prevent concurrent requests from exceeding the limit.
- **Implementation:** `supabase/migrations/20261107121735_momo_import_free_tier_quotas.sql` adds the import-source field and server-side enforcement. The Nitro endpoint maps quota errors to terminal per-item results; mobile manual, catch-up and native queue paths display those results.
- **Rollout status:** the migration is local source only and has not been applied remotely. `EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT` remains disabled in the checked-in EAS profiles, so automatic capture is not available in those builds. The automatic quota is labeled by the API request source; the 20-import total is enforced server-side even if a client falsifies that label.

## 14. Local Android retest (2026-11-16)

- **Database blocker fixed:** the legacy `sms_import_logs_check` rejected the structured RPC's `processing` status even though the expanded parse-status constraint allowed it. The forward migration `supabase/migrations/20261116120000_fix_sms_import_log_status_constraint.sql` removes the stale check and preserves the invariant that a `parsed` log has a linked transaction. It was applied to the local CediWise database only; remote state was not inspected or changed.
- **Local API blockers fixed:** `cediwise-web-official/server/api/v1/sms-import.options.ts` now handles Nitro's separately routed OPTIONS request; the local preflight returned 204. Development builds accept HTTP only for loopback/emulator hosts, while HTTPS remains required in production.
- **Android emulator checks:** on a Pixel 9 Pro API 36 emulator, pasting a supported synthetic MTN payment produced one transaction; repeating it returned “Already imported”; unsupported text was rejected; a P2P transfer opened review without insertion; and too-short input kept submit disabled. The structured path stored no raw message body.
- **API checks:** malformed input returned 400, a valid candidate without auth returned 401, and CORS preflight returned 204. No remote endpoint was used.
- **Automated checks:** mobile Jest 82 suites / 775 tests passed; focused SMS API Vitest 4 files / 39 tests passed; mobile TypeScript passed; local pgTAP passed 4 / 4 constraint regressions. A fresh Android debug build installed successfully on the emulator.
- **Permission boundary:** SMS permissions stayed denied. Historical inbox scan, automatic SMS reception, background upload/retry, permission revocation, and the real Android permission prompt were not exercised.
- **Fixture cleanup:** the synthetic local cycles, categories, SMS log, and linked transaction were removed after the retest. Auth users and migrations were retained.
- **Local infrastructure note:** Supabase reports a PostgreSQL collation-version mismatch (153.120 vs 153.121); it did not fail the tests. No collation refresh was performed.

## 15. Permission-gated Android inbox retest (2026-11-17)

- **Classification blocker fixed:** an AT Money message containing “You have sent … for data bundle” was previewed as `airtime_data` but assigned no classification, so the API returned `needs_review` after the review button allowed submission. The preview now derives classification from its event type: recognized airtime/data/bill/merchant expenses are expenses, while P2P sends still require the user to choose expense or transfer. The focused regression test covers both cases.
- **Android inbox matrix:** a Pixel 9 Pro API 36 emulator surfaced four eligible synthetic candidates: two identical MTN receipt messages, one Telecel P2P send, and one AT Money data bundle expense. Synthetic inbound, OTP, failed, pending, and unknown-sender messages were not surfaced. The 2-, 7-, and 30-day scan windows returned the same four candidates because all test messages were recent. The reversal message was not included in the manual expense review; the automatic reversal queue was not tested.
- **Local import results:** after choosing Transfer for the Telecel P2P item, it created no expense. The repeated MTN receipt produced one GHS 40.00 transaction total, and the AT Money data bundle produced one GHS 12.50 transaction. Both structured logs stored no SMS body. The focused Jest file passed 8/8 tests and mobile `tsc --noEmit` passed after the fix.
- **Permission boundary:** READ_SMS and RECEIVE_SMS were granted at the end of the emulator run. Revoking READ_SMS displayed the app’s “Permission required” disclosure; Android regranted READ_SMS after the app’s request, so a manual OS denial choice was not observed. Automatic capture remained off and unavailable under the release-time feature flag; no SMS receiver or background-worker upload was exercised.
- **Cleanup:** the marked local budget cycle, category, two transactions, and two import logs were removed; the local auth user and migration were retained. All 12 synthetic SMS rows were removed from the emulator inbox. The local SMS API was stopped after the test; Expo remained on port 8081 and local CediWise Supabase remained running.
- **Local infrastructure note:** the PostgreSQL collation-version mismatch (153.120 vs 153.121) remains; no refresh was performed. No remote Supabase project was contacted.

## Source map

See section 4; related docs/features/budget-tracking/CURRENT_STATE.md, docs/audits/SECURITY_AUDIT.md, docs/architecture/DATA_FLOW.md.



## 16. Sender filtering hardening and Ghana sender-name research (2026-11-17)

- **Evidence-backed sender names:** current brands are MTN MoMo, Telecel Cash, and AT Money; AirtelTigo and Vodafone labels are retained for historical inbox compatibility. Telecel’s official FAQ explicitly identifies `T-Cash` as its e-wallet notification sender. MTN’s official help page documents `Mobile Money` for registration completion only; a transaction alert header is not confirmed by that page. `MobileMoney` appears in community parser examples for transaction parsing. Reviewed AT carrier pages do not name an exact transaction sender header. The allowlist is compatibility policy, not carrier certification.
- **Exact filter:** foreground scan and Kotlin parser now use exact canonical alias membership, reject control characters and non-ASCII look-alikes, and still require provider-shaped transaction wording. Only explicitly listed space/hyphen variants are accepted; periods, underscores, and decorative punctuation are rejected. Unknown supplied senders cannot fall back to body-only inference. Generic `MOMO`, phone numbers, and short numeric codes remain excluded.
- **Money/date validation:** shared TypeScript amount parsing and native checks reject malformed grouping, excess precision, unsupported currency tokens, zero/unsafe principal amounts, malformed fees, and invalid scan timestamps. `GH₵`, `GH¢`, and `GHC` are normalized to `GHS`.
- **Local verification:** focused Android SMS Jest coverage passed 7 suites / 182 tests, including 100 named adversarial scenarios. The complete mobile Jest suite passed 83 suites / 915 tests; SMS-scoped TypeScript checking passed; the full mobile TypeScript check stopped on an existing unrelated TS2532 in untracked `contexts/IOSHeaderCoordinatorContext.tsx:271`; Android `:app:compileDebugKotlin` passed after the canonical parser was synchronized into the generated source tree. `git diff --check` passed for the task’s source/test files.
- **Emulator foreground scan:** one emulator-console-injected synthetic `MobileMoney` outflow appeared as a GHS 40.25 QA Shop review candidate. The review was canceled without submission and the tagged inbox row was removed. The emulator inbox contained 100 total rows during the scan, including the tagged row, and showed 43 candidates; 99 rows were pre-existing and 42 other candidates were not reviewed.
- **Unverified runtime boundary:** no Ghana carrier SIM transaction, permission-denial/revocation flow, native auto-capture receiver processing, background-worker upload, or carrier/device compatibility was verified. Auto-capture remains release-gated. No remote Supabase project was accessed.

## 17. SMS import privacy minimization and clean inbox audit fixture (2026-11-17)

- **Legacy insert fix:** `importOneSmsMessage` parses and categorizes in memory, then stores no sender/body and only `txId`/`reference` for reversal matching. A successful-expense regression asserts that neither the import-log row nor transaction payload contains the body or an unparsed marker.
- **Database invariant:** migrations `20261117120000_sms_import_raw_message_minimization.sql` and `20261117130000_sms_import_parsed_metadata_minimization.sql` scrub old values and enforce null `raw_message`, null `sender`, and `parsed` keys limited to reversal identifiers. Both migrations are recorded as applied only in local CediWise Supabase; aggregate preflight found zero rows to scrub. Three unrelated pending local migrations were left unapplied. No remote migration or database was touched.
- **Local tests:** all five SMS API Vitest files passed 80 tests; web TypeScript checking passed; the scoped pgTAP privacy/constraint file passed 7/7 tests; the full mobile Jest suite passed 83 suites / 916 tests. A controlled clean-inbox regression expects exactly three valid provider outflows and excludes promos, incoming credit, look-alike senders, malformed amounts, and out-of-window/invalid timestamps.
- **Remaining test boundary:** this controlled fixture audit is source-level, not a fresh emulator inbox. The previous emulator contained 99 pre-existing messages and 42 unaudited candidates beyond the injected fixture; those messages were not inspected. Carrier SIM delivery, permission denial/revocation choice, background capture/upload/retry, and physical-device compatibility remain unverified. Auto-capture stays disabled.

## Section 6 rank 5 release-gate recheck (2026-12-05)

- The local Supabase migration ledger contains the five relevant structured import, status, raw-message minimization, parsed-metadata minimization, and deleted-transaction state migrations. This confirms local ledger state only.
- All three EAS profiles set `EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT` to `false`; source treats that environment value as a hard kill switch ahead of cached or remote flag overrides. No flag was changed.
- The API requires `SMS_IMPORT_HMAC_SECRET` for fallback deduplication when a candidate has no receipt ID. Secret presence was not checked; no secret value was read.
- Google Play currently lists SMS-based money management (including budgeting) among possible exception use cases, but the use is subject to declaration and review; approval for CediWise was not verified. The required privacy declaration also needs reconciliation: `app/privacy.tsx` says import logs containing SMS text are kept for 180 days, while the checked-in minimization migrations enforce `sms_import_logs.raw_message IS NULL`. No device or carrier test was run because Expo/Metro remains stopped at the owner's request. Keep this feature release-gated.

## Section 6 rank 5 source safeguard follow-up (2026-12-07)

- With `EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT` off, the Android config plugin removes `READ_SMS` and `RECEIVE_SMS` entries and adds manifest-merger removal markers for the SMS-listener dependency permissions. It omits the MoMo receiver. With the flag explicitly on for local verification, it restores the permissions and receiver; the checked-in EAS profiles remain flag-off.
- Android permission capability and request helpers now fail closed when the flag is off. The tracking control, inbox scan route/action, and scan-oriented copy are gated; paste-and-review remains available. Automatic capture remains separately disabled by `ANDROID_AUTOMATIC_CAPTURE_ENABLED`.
- SMS uploads are bound to the initiating user ID. The client checks the refreshed stored session immediately before upload and cancels without a request if the account changed. This is a client safeguard; server-side authorization continues to rely on the verified bearer token.
- Verification: focused mobile Jest passed 7 suites / 102 tests, including manifest behavior, permission gating, account mismatch cancellation, parser/review helpers and queue behavior. `npx tsc --noEmit --pretty false` passed.
- Still partial: no fresh prebuild/Gradle manifest merge or installed Android device journey was run, and no local SMS API/database end-to-end run was performed. Existing generated Android files may be stale until a clean native build. EAS stays flag-off. The existing privacy-copy mismatch about 180-day SMS-text retention remains unresolved; it needs a separate copy review before release.
