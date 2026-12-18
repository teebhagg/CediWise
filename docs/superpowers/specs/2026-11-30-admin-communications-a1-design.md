# Admin communications A1: authorization coverage

**Date:** 2026-11-30  
**Status:** Design approved; local implementation and focused checks complete  
**Scope:** Email and SMS server action authorization

## Problem

Email and SMS actions use the privileged Supabase service client to read recipient data, campaign records and delivery details, and to initiate sends. Every exported action must enforce the verified administrator policy itself because a dashboard route or layout check does not authorize a directly invoked server action.

The current working tree already contains `requireAdminUser()` checks across the exported email and SMS actions. The working tree also contains broader email changes. Preserve all existing edits and limit A1 work to authorization and focused verification. In particular, the working tree has a guard in `buildNewsletterRecipients()` that is not present in the staged version.

## Design

- Keep the current server-side `requireAdminUser()` boundary in `lib/actions/emails.ts` and `lib/actions/sms.ts`.
- Ensure every exported privileged action calls that boundary before service-role reads, writes, or provider sends.
- Test authorization at the public action boundary: unauthenticated callers must be rejected before role checking; authenticated non-admin callers may incur the existing `admin_users` role lookup, but must be rejected before campaign or recipient reads/writes or provider dispatch; an admin can continue through the authorized path.
- Keep email and SMS behavior, recipient data contracts, campaign schema, and provider behavior unchanged.
- Do not introduce a shared authorization wrapper, role model, migration, or unrelated consent/retry behavior in A1.

## Affected source and test scope

- `cediwise-dashboard/lib/actions/emails.ts`
- `cediwise-dashboard/lib/actions/sms.ts`
- Focused dashboard tests following the existing `admin-action-authorization.test.ts` convention.
- Cover every exported action: six email actions (`buildRecipientsFromUserIds`, `buildRecipientFromFeedback`, `buildNewsletterRecipients`, `queueEmailCampaign`, `listEmailCampaigns`, `listEmailRecipients`) and three SMS actions (`buildRecipientsFromUserIds`, `queueSmsCampaign`, `listSmsCampaigns`).

## Acceptance criteria

1. Every exported privileged email/SMS action rejects unauthenticated and non-admin identities before campaign/recipient data access, mutations, or provider sends. An authenticated rejection may perform only the existing administrator-role lookup.
2. Administrator calls retain the current action behavior and return contract.
3. The `buildNewsletterRecipients()` authorization guard remains in the working tree and is covered.
4. Tests use representative valid inputs for denied and allowed calls, cover ordinary users and non-admin staff, and prove denied calls do not read campaign/recipient data, mutate campaign state, or invoke providers. Mock provider `fetch` and assert it is not called on denial.
5. Targeted dashboard tests, TypeScript, and relevant lint checks pass; any unavailable integration evidence is reported separately.
6. No unrelated user changes are overwritten or staged.

## Review and evidence limits

An independent Sol review is required by repository policy for authorization changes. Local tests can establish action-level behavior, but do not prove deployed Supabase authorization or provider behavior. No database, provider, deployment, or production operation is in scope.

**Completion evidence:** The dashboard authorization test suite now covers all nine exports for anonymous, ordinary-user, non-admin-staff, and admin identities. Focused Vitest (42 tests), dashboard TypeScript, targeted ESLint, and `git diff --check` passed. Independent Sol review approved the final guards and tests. Database/RLS integration, deployed authorization, and live provider behavior remain unverified.
