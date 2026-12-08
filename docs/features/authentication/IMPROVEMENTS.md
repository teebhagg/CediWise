# CW-MOB-01 — Authentication and account lifecycle improvements

**Last reviewed:** 2026-10-28  
**Evidence basis:** [Current state](CURRENT_STATE.md), auth routes and utilities. Recommendations are proposals, not accepted requirements. No provider or deletion flow was exercised.

## A. Fix existing defects

### A1. Make the phone-auth exchange an owned, testable contract — P1

- **Evidence:** Verified local source calls auth-phone-firebase from cediwise-mobile-app/utils/auth.ts, but no matching function implementation is in supabase/functions/. Whether the function is maintained elsewhere or deployed is Needs Validation.
- **User benefit:** Prevents an OTP flow that collects a code but cannot establish a durable Supabase session.
- **Approach:** Identify the canonical implementation owner; store its source or a versioned contract here; validate Firebase token issuer/audience, expiry, account mapping, rate limits and response schema.
- **Complexity:** M.
- **Dependencies:** Firebase project, Supabase Auth, auth routes, provider secrets and function deployment.
- **Risks:** Changing identity linking can orphan or duplicate accounts; preserve existing user IDs and recovery.
- **Test strategy:** Contract tests for valid/expired/wrong-project tokens, throttling, duplicate phone identity and transient provider failure; native sign-in smoke test after build.
- **Priority:** P1; source gap is verified, user impact depends on external availability.

### A2. Verify deletion and logout cleanup across all user-bound state — P1

- **Evidence:** Profile calls a delete-account function and logout clears stores/queues (app/profile/index.tsx, utils/auth.ts, utils/resetStoresOnLogout.ts); remote cascade and queued-work disposition are not proven. Source path: `cediwise-mobile-app/utils/auth.ts`.
- **User benefit:** Users can leave safely without another account seeing cached financial data or queued writes resurrecting records.
- **Approach:** Define deletion as a server-confirmed lifecycle, then clear user-scoped caches/queues and return an auditable success/failure result. Make retries idempotent.
- **Complexity:** L.
- **Dependencies:** delete-account Edge Function, all user-owned tables, local budget/SME/MoMo stores, identity providers.
- **Risks:** Over-deletion, partial cascade, or clearing local data before remote deletion succeeds.
- **Test strategy:** Database cascade integration test, offline/interrupted deletion retry, account switch, queue-after-delete and provider-linked account cases.
- **Priority:** P1.

## B. Refine existing capabilities and workflows

### B1. Improve OTP recovery and resend feedback — P2

- **Evidence:** app/auth/otp.tsx validates six digits and enforces a 60-second client cooldown; provider/server throttling and expired-code guidance are not visible in this screen. Source path: `cediwise-mobile-app/utils/auth.ts`.
- **User benefit:** Reduces repeated failed attempts and lets users recover from expired codes or a mistyped phone number.
- **Approach:** Show masked destination, expiry/attempt guidance, change-number action, retry-after information from server, and preserve the code only when safe.
- **Complexity:** S-M.
- **Dependencies:** OTP function response contract and localization/copy decisions.
- **Risks:** Disclosing account existence or weakening abuse protections with overly specific errors.
- **Test strategy:** UI tests for resend cooldown, invalid/expired code, changed number, provider timeout and accessible error announcements.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Define an account recovery and identity portability flow — P2

- **Evidence:** Current source supports phone OTP, Google and Apple sign-in; no self-service recovery method beyond provider re-authentication is established (app/auth/, utils/auth.ts). Source path: `cediwise-mobile-app/utils/auth.ts`.
- **User benefit:** Reduces lockout after losing a phone/provider account and supports safe account continuity.
- **Approach:** Product-design recovery options, verify identity server-side, protect account linking with confirmation, and make export/deletion state discoverable.
- **Complexity:** L.
- **Dependencies:** Identity provider capabilities, support operations, risk controls and account-data export policy.
- **Risks:** Social engineering and account-takeover paths if recovery is weaker than sign-in.
- **Test strategy:** Threat-model review plus integration cases for lost device, provider unlink, phone number change and duplicate identity.
- **Priority:** P2.

## Requirements to resolve

- Which provider is canonical for phone OTP exchange, and who owns it?
- What is the account deletion SLA and which third-party data must also be deleted?
- Should users change phone numbers or recover through a second factor?
- Does recovery expose whether an account exists?

