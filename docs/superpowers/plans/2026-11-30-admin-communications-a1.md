# Admin Communications A1 Implementation Plan

> **For agentic workers:** Use this plan task-by-task. This scope is small enough for inline implementation; no subagent implementation is planned.

**Goal:** Prove every exported email and SMS campaign action enforces administrator authorization before campaign or recipient access, mutation, or provider dispatch.

**Architecture:** Keep the existing action-local `requireAdminUser()` checks in `emails.ts` and `sms.ts`. Strengthen the dashboard's existing shared action-authorization test matrix with representative valid inputs for anonymous, ordinary-user, non-admin-staff, and admin identities, asserting denied callers stop before the action's service-role client and provider fetch.

**Tech Stack:** Next.js server actions, TypeScript, Vitest, existing Supabase client and admin-check mocks.

**Spec:** `docs/superpowers/specs/2026-11-30-admin-communications-a1-design.md`

## Global Constraints

- Every exported privileged email/SMS action rejects unauthenticated and non-admin identities before campaign/recipient access, mutations, or provider sends.
- An authenticated rejection may perform only the existing administrator-role lookup.
- Keep email/SMS behavior, recipient data contracts, campaign schema, and provider behavior unchanged.
- Do not introduce a shared authorization wrapper, role model, migration, or consent/retry behavior.
- Preserve existing user changes; do not stage or commit files.
- Local tests do not prove deployed Supabase authorization or provider behavior; report those evidence limits.

---

## File Structure

- Modify `cediwise-dashboard/lib/actions/admin-action-authorization.test.ts`: extend the existing public-action authorization matrix. Do not rewrite unrelated dashboard action tests in this file.
- Review `cediwise-dashboard/lib/actions/emails.ts` and `cediwise-dashboard/lib/actions/sms.ts`: verify each current guard remains first in each exported privileged action; make a source edit only if a test or review identifies a missing guard.

## Task 1: Cover all email and SMS actions with realistic authorization cases

**Files:**

- Modify: `cediwise-dashboard/lib/actions/admin-action-authorization.test.ts`
- Read: `cediwise-dashboard/lib/actions/emails.ts`
- Read: `cediwise-dashboard/lib/actions/sms.ts`

**Interfaces:**

- Keep the current exported action imports and existing Vitest mocks for `createClient`, `createAdminClient`, and `isAdmin`.
- Define a typed table of nine actions using valid, synthetic inputs:

```ts
const campaignActions: Array<[string, () => Promise<unknown>]> = [
  ["email recipients by user", () => buildEmailRecipients(["user-1"])],
  ["email recipient from feedback", () => buildRecipientFromFeedback("feedback-1")],
  ["newsletter recipients", () => buildNewsletterRecipients()],
  ["email campaign queue", () => queueEmailCampaign({
    templateKey: "general_update",
    subject: "Synthetic test",
    messageBodyHtml: "<p>Synthetic test message</p>",
    audienceType: "single",
    recipients: [{ email: "recipient@example.test" }],
    source: "emails_section",
  })],
  ["email campaigns", () => listEmailCampaigns(1, 10)],
  ["email recipients", () => listEmailRecipients("campaign-1", 1, 10)],
  ["SMS recipients", () => buildSmsRecipients(["user-1"])],
  ["SMS campaign queue", () => queueSmsCampaign({
    templateKey: "general_update",
    message: "Synthetic test message",
    audienceType: "single",
    recipients: [{ phone: "+233201234567" }],
    source: "sms_section",
  })],
  ["SMS campaigns", () => listSmsCampaigns(1, 10)],
];
```

- The fixtures use valid current values: both template unions contain `general_update`, email source contains `emails_section`, SMS source contains `sms_section`, and the synthetic email and phone pass the action validators.
- Use a denied identity fixture with `user: null` for anonymous, a normal authenticated user fixture, and a distinct non-admin staff fixture. Resolve `isAdmin` to `false` for the latter two.
- For allowed-path cases, resolve `isAdmin` to `true` and provide deterministic synthetic results for the action's Supabase query chains and provider fetches. Assert the existing result shape for each of the nine actions.

- [x] **Step 1: Replace empty inputs in the communications denial cases with the valid synthetic inputs above.** Keep existing unrelated entries unchanged.
- [x] **Step 2: Add anonymous, ordinary-user, and non-admin-staff denial cases for all nine actions.** For anonymous, set `createClient().auth.getUser()` to return `{ data: { user: null } }` and assert `isAdmin` is not called. For authenticated denials, return a synthetic user and `isAdmin(false)`. For every denied case, assert the action rejects with `Unauthorized`, `createAdminClient` is not called by the action, and the stubbed global `fetch` is not called.
- [x] **Step 3: Add a successful admin case for each action.** Set `isAdmin(true)`, return synthetic auth-user, feedback, newsletter, campaign, and recipient data from the Supabase client mock, and return successful responses from the mocked email/SMS provider fetches. Assert the existing return shape and assert `isAdmin` receives the verified user ID and email from `getUser()`.
- [x] **Step 4: Run the focused test against the current guarded actions.** Run `cd cediwise-dashboard && npm test -- lib/actions/admin-action-authorization.test.ts`. The result was all 42 tests passing, covering the denial matrix and successful admin cases. Do not temporarily remove or alter action guards in the already-dirty source files to perform mutation testing.
- [x] **Step 5: Review action source and the final test diff.** Confirm all nine exports call `requireAdminUser()` before service-role data actions, and verify the only final diff in this task is the focused test update unless a missing guard is demonstrated.
- [x] **Step 6: Run targeted static checks.** Run `cd cediwise-dashboard && npx tsc --noEmit` and `cd cediwise-dashboard && npx eslint lib/actions/admin-action-authorization.test.ts lib/actions/emails.ts lib/actions/sms.ts`. Report any pre-existing or unrelated failures separately.

## Completion Review

- Confirm the test matrix contains all nine public actions and all four identity categories.
- Confirm anonymous requests stop before `isAdmin`; authenticated non-admin requests stop before campaign/recipient client access; no denied request dispatches `fetch`; admin actions retain each current result shape and pass the verified ID/email into `isAdmin`.
- Confirm the `buildNewsletterRecipients()` guard remains in the working tree, even though it is absent from the staged version.
- Recheck `git diff` for the test file and action files. Do not stage or commit. If a commit is later requested, first present the repository's required intent, exact content list, and Conventional Commit message proposal.
- Record that no database, production, deployment, provider, or real-recipient operation was performed. Migration/RLS integration, external provider behavior, and live E2E evidence remain open.
