# Auth Login Flow: Design and Remediation

Design doc for fixing critical and medium-priority issues in the login process. Implementation order is by severity; approval of this doc precedes implementation.

---

## 1. Problems Summary

| Priority     | Area            | Issue                                                                                                      |
| ------------ | --------------- | ---------------------------------------------------------------------------------------------------------- |
| **Critical** | Architecture    | No single auth state; root index doesn’t coordinate with AuthContext; routing duplicated across 5+ places. |
| **Critical** | Post-auth route | `getPostAuthRoute` runs on every login path; possible profile/session race for first-time users.           |
| **High**     | UX / copy       | Generic “data was not saved” messages; no retry; one link sends users to OTP without phone.                |
| **High**     | Error handling  | Root and callback send to auth/onboarding on any error; no retry or differentiation.                       |
| **Medium**   | Name screen     | Possible flash of form before redirect when name already set.                                              |
| **Medium**   | Design tokens   | Hardcoded colors on root/callback; no shared auth tokens.                                                  |

---

## 2. Solutions (by implementation order)

### 2.1 Single auth state and route-after-login (Critical)

- **Goal**: One place owns “logged in” and “where to go next”; root and all login paths only report success/failure and persist, then defer to that place.
- **Approach**:
  - Introduce a small **auth gate** (e.g. in root layout or a dedicated wrapper): it reads from storage (or refreshed session), sets AuthContext, and decides route. All “I just logged in” paths call a single function: **`onLoginSuccess(userId: string)`** which (1) ensures storage is written and read back, (2) triggers AuthContext refresh, (3) runs `getPostAuthRoute(userId)` once, (4) navigates to that route.
  - Root `app/index.tsx`: Only “restore or redirect.” If `refreshStoredSession()` returns data → call `onLoginSuccess(stored.user.id)`. If Supabase session exists but not local → persist, read back, then `onLoginSuccess`. Otherwise → redirect to onboarding or auth. No direct `router.replace(route)` from index; route decision lives in `onLoginSuccess`.
  - Auth screens (OTP, name, Google, callback): On success they persist (existing flow), read back; if stored user exists they call `onLoginSuccess(stored.user.id)` instead of calling `getPostAuthRoute` and `router.replace` themselves.
- **Outcome**: Single place for “post-login route” and optional retry/back-off; root and AuthContext stay in sync.

### 2.2 Profile/session race for first-time users (Critical)

- **Goal**: Avoid sending users to vitals or home before a profile row exists.
- **Approach**:
  - In `getPostAuthRoute` (or immediately after login): if remote `profiles` fetch returns “no row,” optionally trigger an upsert or wait for trigger, then re-fetch status once before deciding `/vitals` vs `/(tabs)`. Alternatively ensure Supabase creates profile synchronously (e.g. trigger on `auth.users` insert) and treat “no profile” as “go to vitals” with a guard on vitals that creates profile if missing.
  - Document assumption: profile is created by backend on first sign-in; if not, add a single “ensure profile” step before routing.
- **Outcome**: No landing on vitals/home with missing profile.

### 2.3 User-facing errors and retry (High)

- **Goal**: Replace technical “data was not saved” with short, actionable copy and retry.
- **Approach**:
  - Centralize “persist and verify”: e.g. **`persistAuthAndVerify(authData): Promise<StoredAuthData | null>`** in `utils/auth.ts` — calls `storeAuthData`, then `getStoredAuthData`, returns result. All login paths use it; navigate only when non-null.
  - Replace “Sign-in succeeded but data was not saved” / “Name saved but session was not stored” with one message, e.g. “We couldn’t save your sign-in on this device. [Try again].” Retry = re-run same persist + read-back (and, if applicable, same `onLoginSuccess`).
  - Callback screen: on failure or missing session after a short wait, show “Sign-in didn’t complete” with [Try again] (re-run callback logic or redirect to `/auth?reason=callback_failed` and show specific message on auth screen).
- **Outcome**: Clear, actionable errors and one primary retry action.

### 2.4 Root and callback robustness (High)

- **Goal**: Avoid logging users out on transient errors.
- **Approach**:
  - Root index: On exception in `checkSession`, if we have stored auth or refresh token, retry once or twice with short back-off before sending to onboarding. Only then show “Couldn’t restore sign-in” and redirect to auth/onboarding.
  - Callback: Same idea — retry getSession or processUrl once/twice on failure; then show “Sign-in didn’t complete” + [Try again] and optionally redirect to auth with a query param for message.
- **Outcome**: Transient failures don’t force logout; user gets a retry path.

### 2.5 Remove “Already have a code?” link (High – product decision)

- **Goal**: Remove the broken flow that sends users to OTP without a phone.
- **Approach**: Remove the “Already have a code?” link from the auth landing screen entirely. No replacement flow in this change.
- **Outcome**: No dead-end OTP screen without phone.

### 2.6 Name screen redirect (Medium)

- **Goal**: Avoid flash of form when user already has a name.
- **Approach**: On name screen mount, show a minimal loading state (e.g. spinner or skeleton) until `getStoredAuthData()` resolves. If `auth?.user?.name?.trim()` and `auth?.user?.id`, then redirect; otherwise show the form.
- **Outcome**: No brief form flash before redirect.

### 2.7 Design tokens for auth screens (Medium)

- **Goal**: Consistent look and easier theming for auth.
- **Approach**: Define a small set of tokens for auth: background, text primary/muted, button primary, spinner color, error text. Use them in root index, callback, auth landing, OTP, and name (replace hardcoded `#020617`, `#E5E7EB`, `#9CA3AF` etc. with token-backed values).
- **Outcome**: Single source for auth colors; consistent loading/error states.

---

## 3. Implementation order

1. **Persist and verify** — Add `persistAuthAndVerify` and use it everywhere we currently do store + read-back.
2. **Remove “Already have a code?”** — Remove link from auth landing (solution 2.5).
3. **onLoginSuccess and central route** — Add `onLoginSuccess(userId)`, move all post-login routing into it, and have root + auth paths call it (solution 2.1).
4. **Root and callback retry** — Retry logic in root index and callback; clearer error copy and [Try again] (solutions 2.3, 2.4).
5. **Profile/session race** — Ensure profile exists before route and/or guard vitals (solution 2.2).
6. **Name screen loading** — Loading state on mount until stored auth check (solution 2.6).
7. **Design tokens** — Auth tokens and apply to root, callback, auth screens (solution 2.7).

---

## 4. Files to touch (reference)

- `app/index.tsx` — Root session check; use `onLoginSuccess`, retry.
- `app/auth/index.tsx` — Use `persistAuthAndVerify` / `onLoginSuccess`; remove “Already have a code?” link.
- `app/auth/callback.tsx` — Use `onLoginSuccess`; retry and error UI.
- `app/auth/otp.tsx` — Use `persistAuthAndVerify` (via verifyOtp) and `onLoginSuccess`.
- `app/auth/name.tsx` — Mount loading state; use `onLoginSuccess`; optional `persistAuthAndVerify` after name update.
- `utils/auth.ts` — Add `persistAuthAndVerify`; optionally export `onLoginSuccess` or host it in a small auth-route module.
- `utils/profileVitals.ts` — Optional: ensure-profile step in or around `getPostAuthRoute`.
- `contexts/AuthContext.tsx` — Optional: expose or consume `refreshAuth` from `onLoginSuccess`.
- New (optional): `utils/authRouting.ts` or similar — `onLoginSuccess(userId)`, `getPostAuthRoute`, retry, navigate.
- Design tokens: new or existing theme/tokens file; apply in auth screens and root/callback.

---

## 5. Out of scope for this doc

- PKCE or OAuth URL token handling changes.
- Changing Firebase phone confirmation from module scope.
- Full auth state machine (e.g. XState); the “single onLoginSuccess” flow is the minimal version.

---

_Document created: 2026-02-28. Filename timestamp: 153045._
