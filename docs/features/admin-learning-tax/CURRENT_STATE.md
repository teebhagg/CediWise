# CW-ADM-02 — Learning content and tax configuration administration

**Last reviewed:** 2026-12-11
**Local implementation update (2026-12-01):** Tax config has source/effective-date/version/validation provenance, NHIF transfer rate, admin-only actions, revision-checked draft edits/deletes, and atomic revision-checked activation in source. A draft additive migration enforces one-at-a-time publication, published-rule immutability, public column grants that exclude verifier UUIDs, and deletion-compatible verifier handling. Sixteen dashboard action tests pass locally. Migration application, authenticated UI use and hosted publication remain unverified. Existing-admin quiz/glossary publishing and published-only public reads are separate local features.
**Evidence status:** Dashboard source, local provenance UI and focused source preview tests were reviewed. The provenance migration appears in the local Supabase migration ledger. Local Edge Function fetch now reaches SSNIT but its malformed folded HTTP headers are rejected (`invalid HTTP header parsed`); a linked REST endpoint returned 401. No tax draft was saved or rule activated. Dashboard `.env.local` Supabase entries are now pinned to the local stack; the first server's effective target was not proven. The dashboard's stale 30-day copy was corrected to match the owner-approved mobile cache policy. Local per-action guards are not runtime authorization evidence.

**Authorization recheck (2026-12-05):** The lesson, progress, T-Bill, tax-config, app-version, feature-flag and literacy-content dashboard actions in the scoped inventory check admin identity before service-role access. The focused dashboard authorization run passed 105/105 tests, including action denial coverage. Hosted exposure and action reachability remain unverified.

## 1. Purpose and problem solved

Allows administrators to manage learning content/progress feedback, T-Bill rate records and tax schedules consumed by mobile/web calculators.

## 2. Target user and expected outcome

Administrators responsible for learning content, rate and tax records. Expected outcome: publish correct, dated educational content and statutory configuration that is consistent across product surfaces.

## 3. Current capabilities and journey

Learning-data dashboard lists, edits and deletes lessons; views progress/feedback; and manages T-Bill rates. Tax-config UI lists and creates configurations and supports activation/update/delete. Local tax form/actions capture an HTTPS official source URL, legal effective date, rule version, validation timestamp, and verifier admin ID. Published rows are preserved when edited; edits create drafts. The migration draft keeps verifier UUIDs out of public reads while preserving them for admin review, and allows an admin account to be deleted without blocking on historical rules. These database behaviors are not runtime verified. Immutable before/after reason history is not implemented. **Confirmed owner workflow (2026-11-28):** admins check current official GRA/SSNIT information, enter reviewed values in tax-config, and activate the server rule; mobile users receive it on startup/foreground and keep the last validated version for offline use. Web and education calculators still use separate rule paths.

## 4. Screens, components, hooks, state, services, persistence

- Routes: cediwise-dashboard/app/(dashboard)/learning-data/ and tax-config/.
- Actions: lib/actions/lessons.ts, progress.ts, lesson-feedback.ts, tbill-rates.ts, tax-config.ts.
- Data: lessons, user_lesson_progress, lesson_feedback, live_tbill_rates, tax_config.
- Consumers: cediwise-mobile-app/stores/lessonsStore.ts; utils/taxSync.ts; calculators/paye-ssnit.ts; cediwise-web-official/src/lib/ghanaTax.ts.
- Admin database client: cediwise-dashboard/lib/supabase/admin.ts.

## 5. Business rules, validation, calculations, edge cases

Content can be bundled in the app and remote in database; a server edit may not affect installed offline bundles. Tax config has active/draft/superseded semantics and local source/version/effective-date/validation fields. The salary screen consumes the provenance contract; cross-surface propagation is incomplete. Checked-in PAYE fallbacks were aligned to GRA's 2026-09 schedule. VAT/legal applicability is separately uncertain. T-Bill rate rows need source/date validation.

## 6. Loading, empty, success, error, offline

Dashboard routes provide list/form flows with server actions; no remote authoring or publication interaction was exercised. Mobile can fall back to bundled lessons and cached tax data. **Confirmed owner tax-cache requirement (2026-11-28):** retain and use the last validated server rule indefinitely while offline; replace it after a newer active server rule is fetched. A first-run offline device may use a labeled bundled estimate. Admin is online-only. Error handling and rollback on partial publication need validation.

## 7. Dependencies

Depends on administrator identity, service-role credentials, tax/legal sources, database constraints, mobile app release/content bundles and web static code. Changes can affect salary, budget, SME ledger, literacy, web calculator and public claims.

## 8. Functional limitations and confusing flows

The admin UI can edit records, but no clearly evidenced two-person approval or signed review history exists in the inspected paths. Editing a rule in database does not update the static web and education calculators. Content and financial-rule changes have different risk profiles but share an administrative dashboard.

## 9. Defects and failure modes

- **Confirmed source security defect:** lesson CRUD, progress and T-Bill server actions still need consistent per-action admin guards. Tax-config and new literacy-content actions check admin membership before service-role access in local source. Local types/RLS contracts pass; authenticated UI use and hosted enforcement are unverified.
- **Confirmed product-data issue:** calculator implementations are not synchronized to one dated source; see CW-MOB-07.
- **Needs Validation:** whether database constraints prevent multiple active configs, whether edits are audited, and whether client cache invalidation happens promptly.

## 10. Performance, accessibility, security, testability

Service-role access bypasses RLS and must be guarded for every action. Tax configuration is high impact; tax actions require admin identity, local publication requires source/date/version and records the verifying admin ID, and published rows cannot be edited or deleted. The additive actor/activation migration is prepared but not applied. Immutable tax before/after reason history is still absent. Learning content now has versioning and publish/unpublish history. Admin tables/forms need keyboard and screen-reader review. No authenticated UI publish test was run.

## 11. Missing capabilities and requirements to confirm

**Confirmed owner requirements (2026-11-28):** every privileged action is admin-only; admins verify current official GRA/SSNIT data and publish reviewed values through this dashboard; mobile retains the last validated server rule for offline use without a fixed expiry. Local source records HTTPS source URL, legal effective date, rule version, validation timestamp and verifying admin ID. Still needed for a complete audit: immutable tax change reason/before-after history, rollback procedure, audit retention, migration application and propagation evidence for installed clients. Two-admin approval remains unconfirmed.

## 12. Proposed improvements

- **Quick wins:** Add authorization at every action and show rule/content source and effective dates.
- **Medium effort:** Add staged activation, change audit and client parity tests for tax updates; version lesson publications and show bundle age.
- **Substantial:** Build controlled tax/content release management with approval, preview, rollback and monitored propagation.

## Source map

cediwise-dashboard/app/(dashboard)/learning-data/; tax-config/; lib/actions/lessons.ts; progress.ts; tbill-rates.ts; tax-config.ts; cediwise-mobile-app/utils/taxSync.ts; cediwise-web-official/src/lib/ghanaTax.ts.

