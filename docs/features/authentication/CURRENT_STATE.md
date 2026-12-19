# Feature CW-MOB-01 — Authentication and account lifecycle

**Last reviewed:** 2026-12-02
**Status:** Local source now implements the dated OTP sunset, support-led announcement fallback, same-account Google/Apple recovery linking, and auth-session transition serialization. Provider linking has not been validated in distributed builds, and server-side OTP enforcement, deployment, deletion completion, and production behavior remain unverified.

## 1. Purpose and problem solved

**Verified:** Provides identity, session restoration, account recovery through provider sign-in, logout, and account deletion for personal-finance data. Local source calls the phone flow “phone sign-in”; it does not implement a local password-reset flow.

## 2. Target user and expected outcome

**Inferred:** New and returning CediWise users should enter the app with a stable account and see their own saved data. Apple/Google users expect their provider identity to remain usable; phone users expect OTP delivery and verification.

## 3. Current capabilities and journey

**Verified:** Entry routes offer phone OTP, Google, and Apple where supported. OTP success stores auth and routes through optional name capture, personalization status, and a notification-permission gate. OAuth callback retries session establishment. Logout clears auth and per-user stores. Profile settings offer two-step account deletion confirmation.

## 3a. Dated OTP sunset and provider recovery linking

**Local source implementation:** From 25 December 2026, the mobile auth screen and public announcements are scheduled to show transition guidance. Phone OTP remains available in current source through 31 January 2027 and is hidden/guarded by the mobile client from 1 February 2027. The mobile client’s asynchronous OTP steps recheck the local cutoff before session exchange and discard a session if it completes after cutoff. These client checks do not enforce the sunset for older builds or direct/backend calls.

**Local source implementation:** Account security can link Google on iOS/Android and Apple on supported iOS devices to the active Supabase user. It checks provider identity ownership, serializes auth session mutations, guards stale recovery persistence after logout, and does not merge accounts. Existing phone-only users receive a recovery reminder after 25 December. The public notice and reminder remain support-led while release gates are false; linking is not yet promoted as available to users.

**Verified locally:** Auth date/identity policy unit suites pass; mobile and web TypeScript checks pass; focused lint passes for auth, OTP, recovery, and batch-review modules; the web production build passes. Callback and auth-context lint is also clean after deferring effect-started work and fixing hook dependencies. Logout now verifies removal of the saved auth credential before best-effort cache cleanup. The latest JS bundle loaded in the iOS development build over local Metro and rendered Home and Profile, including the Account security recovery prompt. Tapping through to the security detail and provider linking was not verified. A fresh iOS simulator binary build could not initialize because CoreSimulatorService/simdiskimaged were unavailable; the Android build stopped at uncached `androidx.exifinterface:exifinterface:1.4.1` in offline mode. The Android emulator package is dated 2026-12-01 and does not contain these latest changes. Device linking and cutoff-boundary E2E, public web browser E2E, provider-console configuration, server enforcement, and distributed-build verification are **Needs Validation**. Source presence is not release readiness.

## 4. Screens, state, services, and persistence

- Screens: `cediwise-mobile-app/app/auth/index.tsx`, `otp.tsx`, `name.tsx`, `callback.tsx`, `app/index.tsx`, `app/(tabs)/(home,budget,learn,business)/profile/index.tsx`.
- Orchestration: `contexts/AuthContext.tsx`, `utils/authRouting.ts`, `hooks/useAuth.ts`, `hooks/useAuthRefresh.ts`.
- Providers/services: `utils/auth.ts`, Supabase Auth, Firebase Phone Auth, Google Sign-In, Apple Authentication, `services/androidMoMoQueue.ts`, notification token cleanup, `utils/resetStoresOnLogout.ts`, `supabase/functions/delete-account/`.
- Persistence: Native session tokens use Expo SecureStore; web session tokens use AsyncStorage. Other user financial caches are separate and are not cleared by token storage alone.

## 5. Rules, validation, and edge cases

**Verified:** OTP screen has a 60-second resend cooldown; phone input is digit-validated in the route and normalized to Ghana E.164 in `utils/auth.ts`. Refresh logic uses token expiry plus a two-minute buffer. Apple sign-in has an environment support check. Logout suspends onboarding writes, stops native MoMo capture, deactivates the push token, clears auth, resets stores, and resets navigation. Account deletion invokes a backend function before logout.

**Needs Validation:** Rate limits, OTP expiry, duplicate identity linking, relay-email/name behavior across all providers, concurrent sign-in/logout races on device, and whether deletion cascades all records and provider-held data.

## 6. Loading, empty, success, error, and offline states

**Verified:** Screens expose busy states and user-facing provider/OTP errors. Firebase phone auth reports that it needs a development build in Expo Go. OAuth callback has retry/error presentation. Session restoration can complete without network only when stored credentials remain valid. **Needs Validation:** Offline refresh recovery and recovery from provider-console misconfiguration.

## 7. Dependencies and integrations

Expo Router, Firebase Auth, Supabase Auth, Google Sign-In, Apple Authentication, SecureStore, deep links, Supabase `delete-account`, notification token registration, and MoMo queue cleanup. Provider configuration and native build support are external dependencies.

## 8. Limitations and confusing flows

**Verified:** `requestOtp()` invokes `auth-phone-firebase`, but no matching implementation exists under the local `supabase/functions/` tree. The screen can therefore be source-complete while depending on an externally maintained function. **Needs Validation:** Identify that implementation and its contract. Expo Go cannot exercise native Firebase phone sign-in.

## 9. Confirmed defects and unverified failure modes

- **Confirmed source gap (Verified):** The invoked phone-auth function has no local source counterpart. This is a maintenance/traceability gap; it does not prove that the deployed function is missing.
- **Unverified failure modes (Needs Validation):** OTP abuse controls, stale refresh token handling, account deletion partial failure, and provider callback behavior require remote/device checks.
- **No additional implementation defect confirmed in this read-only pass.**

## 10. Performance, accessibility, security, and testability

**Verified:** Native auth tokens are stored in SecureStore, while web uses AsyncStorage. **Inferred:** Other financial caches in AsyncStorage lack visible app-level encryption. Auth controls have some accessibility labels; full keyboard, screen-reader, and large-text behavior was not exercised. Auth logic is concentrated in a large `utils/auth.ts`; this increases review surface. Existing tests include `utils/__tests__/authProviderDisplay.test.ts`, but no end-to-end provider or deletion test was inspected. No tests were run for this report.

## 11. Missing capabilities and requirements to confirm

Confirm supported sign-in/recovery methods per platform, phone OTP rate limits and account-linking rules, whether users can export/delete all data, and the expected deletion SLA. The local source does not define a password reset or self-service recovery path separate from provider re-authentication.

## 12. Proposed improvements

- **Quick wins:** Document the maintained phone-auth function location and provider support matrix; clarify recovery and deletion copy.
- **Medium effort:** Add provider contract and deletion integration coverage, including partial failure and account switch.
- **Substantial:** Define and verify an end-to-end account lifecycle contract across identity providers, local encrypted data, remote retention, and deletion confirmation.

## Source map

`cediwise-mobile-app/utils/auth.ts`; `contexts/AuthContext.tsx`; `utils/authRouting.ts`; `app/auth/`; `app/(tabs)/(home,budget,learn,business)/profile/index.tsx`; `utils/resetStoresOnLogout.ts`; `supabase/functions/delete-account/`; `supabase/migrations/`.

## Development-only local email OTP

**Implemented and locally verified (2026-11-16):**

- **Gate and routing:** Local email OTP requires a development build, the explicit `EXPO_PUBLIC_DEV_EMAIL_OTP_ENABLED` flag, and a private/loopback Supabase URL. It stores the Supabase session through the existing auth store and uses the standard post-auth route.
- **Email delivery:** The local Auth message is captured by Mailpit and displays a six-digit code; no external email provider or hosted project is involved.
- **Simulator verification:** OTP sign-in completed on the iPhone 17 Pro simulator and Android Pixel 9 Pro emulator. iOS reached the app home after optional onboarding was skipped; Android reached the existing name-capture onboarding step after verification. Mobile `npx tsc --noEmit` passed.
- **Release boundary:** The OTP action is unavailable in release builds or when the Supabase URL is hosted.
