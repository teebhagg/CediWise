# CW-MOB-13 — MoMo import improvements

**Last reviewed:** 2026-12-05
**Evidence basis:** `docs/features/momo-import/CURRENT_STATE.md`; `cediwise-mobile-app/hooks/useSmsImport.ts`, `services/{androidMoMoQueue,androidSmsListener,androidSmsPermissions,androidSmsReader,iosMomoHistoryHandoff,smsImportClient}.ts`, `utils/featureFlags.ts`, `eas.json`, `cediwise-web-official/server/api/v1/sms-import.post.ts` and local migrations. No signed build, remote project, Play review or device behavior was checked.

## A. Fix existing defects

Live import is deliberately hard-gated off in the checked-in EAS profiles; product intent is to offer Android Auto-add after release gates pass. The legacy raw-message persistence mismatch has been fixed in local source and the local database now rejects non-null raw bodies. Remote migration state, existing remote rows and purge activation remain unverified.

### A1. Keep automatic import behind an explicit release-readiness contract — P1

- **Evidence:** **Verified:** the product intends Android Auto-add after release gates pass; `eas.json` sets `EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT=false` in examined profiles and `utils/featureFlags.ts` gates the live path. **Needs Validation:** whether policy/schema/secret/device gates are satisfied. Source path: `cediwise-mobile-app/hooks/useSmsImport.ts`.
- **User benefit:** Prevents users being promised an unavailable or unreviewed background capture workflow.
- **Approach:** Document intentional availability by platform/build; enable only after permission disclosure, consent/revocation, migrations/RPC, secret rotation, policy review, signed-build and device gates have named owners and pass evidence.
- **Complexity:** L.
- **Dependencies:** Android native build, Play policy, Supabase migrations/RPC, server secret, EAS profiles and support readiness.
- **Risks:** A static flag can drift from the installed build or server configuration; pair it with runtime capability diagnostics and fail-closed behavior.
- **Test strategy:** Release preflight assertions plus supported-device tests for permission grant/revocation, background capture, retry, logout/account switch, duplicate and API rejection; do not infer readiness from source tests.
- **Priority:** P1; release-blocking if automatic import is advertised before these gates pass.

### A2. Stop retaining raw SMS bodies after processing — P1

- **Evidence:** **Locally fixed (2026-11-17):** `insert.ts` stores no sender/body and only `txId`/`reference` for reversal matching. Migrations `20261117120000_sms_import_raw_message_minimization.sql` and `20261117130000_sms_import_parsed_metadata_minimization.sql` scrub old values and enforce the local storage allowlist. The local database had zero rows to scrub; 7 pgTAP checks and all five SMS API Vitest files passed. The structured candidate RPC stores no raw body. **Confirmed product requirement:** no raw SMS bodies after import; retain only minimal import metadata for 180 days. Remote rows, migration state and purge activation remain **Needs Validation**.
- **User benefit:** Reduces exposure of sensitive financial messages while preserving the import metadata needed for deduplication and support.
- **Approach:** Keep raw bodies in request memory only; persist the approved metadata, transaction link and dedupe digest. Add a forward migration to scrub existing raw bodies without deleting required import metadata, and retain the 180-day metadata purge.
- **Complexity:** M.
- **Dependencies:** Legacy API insert path, `sms_import_logs`, dedupe/retry behavior, forward migration and deployed retention job.
- **Risks:** Removing raw text reduces some support diagnostics; preserve structured outcomes and non-reversible dedupe identifiers without keeping message content.
- **Test strategy:** Assert legacy and structured paths persist no body; verify allowlisted metadata remains for the intended period and is purged after 180 days; verify dedupe/retry behavior; ensure logs and telemetry do not include raw text.
- **Priority:** P1; release-blocking for any path that sends raw SMS while this policy is in effect.

## B. Refine existing capabilities and workflows

### B1. Make manual, iOS Shortcut and Android automatic paths explicit — P2

- **Evidence:** **Verified:** manual/history review exists; iOS uses user-configured Shortcuts handoff, while Android has native capture source. **Confirmed product scope:** Android Auto-add after release gates pass; iOS remains user-triggered Shortcuts/manual import. iOS is not general inbox scanning (`app/profile/import-sms.tsx`, `services/iosMomoHistoryHandoff.ts`). Source path: `cediwise-mobile-app/hooks/useSmsImport.ts`.
- **User benefit:** Users know what each platform actually imports and whether a message is saved automatically or only after review.
- **Approach:** Show per-platform method, permission state, last capture/sync, pending review count and a reason when unavailable; preserve explicit review before saving candidate transactions. Explain that turning off Android Auto-add deletes pending local messages immediately while keeping already imported transactions.
- **Complexity:** M.
- **Dependencies:** `useSmsImport`, native permission state, feature gate and profile import UI.
- **Risks:** “Last checked” may imply complete inbox coverage; label foreground/background and date-window limits accurately.
- **Test strategy:** UI/state tests for unsupported, disabled, denied, queued and ready states; assert opt-out clears the local queue and leaves imported transactions untouched; accessible permissions and candidate-review walkthroughs on Android/iOS.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Add safe correction, reversal and import history — P2

- **Evidence:** **Needs Validation:** source review shows candidate preview/import and duplicate protections, but a complete user-facing correction/reversal history contract is not established. Relevant source: `cediwise-mobile-app/eas.json`.
- **User benefit:** Users can repair an incorrect category/amount or undo an imported transaction without creating unexplained duplicates.
- **Approach:** Keep an import provenance ID on the resulting transaction; provide edit/reverse actions that use existing transaction mutation/idempotency rules and preserve the original message body minimization policy.
- **Complexity:** M.
- **Dependencies:** `budget_transactions`, import identifiers/RPC, expense editing and dedupe semantics.
- **Risks:** Reversal can conflict with later edits or duplicate detection; use explicit linked reversal events and confirmation.
- **Test strategy:** Import/edit/reverse/reimport cases, duplicate webhook and account ownership integration tests, with sensitive-body redaction assertions.
- **Priority:** P2.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### D1. Ship permission-free import paths before Auto-add

- **Downside of A1 dependency:** Auto-add depends on Play approval for SMS permissions, which is uncertain and slow. **Needs Validation:** whether SMS-based money management qualifies as a permitted exception for this app.
- **Alternative:** Release paths that need no SMS permission on both platforms: share an SMS into the app (Android share intent / iOS share sheet), paste text, and import MoMo statement PDFs. Keep Auto-add as an add-on after its gates pass.

## Requirements to resolve

- Which Android versions, devices, regions and message providers should Auto-add support?
- Which metadata fields are necessary to retain for 180 days, and what consent disclosure should describe that retention?

