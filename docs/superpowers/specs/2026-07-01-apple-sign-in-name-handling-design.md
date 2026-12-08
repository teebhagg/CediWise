# Apple Sign-In: Name Capture, Hide My Email & Legacy User Remediation

**Date:** 2026-07-01  
**Status:** Approved for implementation planning  
**Scope:** CediWise mobile app — auth and profile display name  
**Product:** CediWise (`cediwise-mobile-app`)

---

## 1. Executive Summary

Apple Sign-In users who choose **Hide My Email** receive a relay address (`@privaterelay.appleid.com`). That email is valid and should be stored as-is. **Display names are a separate concern:** Apple never puts the name in the identity token; it is only available on the **first** native authorization via `credential.fullName`. CediWise currently requests `FULL_NAME` but does not persist it, and only the phone OTP flow routes users without a name to `/auth/name`.

This spec defines:

1. **Forward fix** — capture Apple name on first sign-in and gate all auth paths when name is missing.
2. **Hide My Email handling** — treat relay email as a normal account email; improve profile copy.
3. **Legacy remediation** — progressive, non-blocking collection for existing users (including infrequent users) who have no name on file.

**Principle:** Name improves personalization but is **not required** to use the app. Never block core flows indefinitely; never attempt to recover a user's real email from a relay address.

---

## 2. Problem Statement

### 2.1 Current behavior

| Area | Current state | Gap |
|------|---------------|-----|
| `signInWithApple()` | Requests `FULL_NAME` + `EMAIL`, calls `signInWithIdToken` | `credential.fullName` is never read or saved |
| Name storage | `extractUserData` reads `user_metadata.full_name` from Supabase | Empty for Apple users because JWT has no name claim |
| Phone OTP | Routes to `/auth/name` when `!stored.user?.name?.trim()` | Correct pattern |
| Google / Apple login | Calls `onLoginSuccess` directly | Skips name gate |
| Session restore (`app/index.tsx`) | `refreshStoredSession` → `onLoginSuccess` | Skips name gate for returning users |
| UI without name | Home: "CediWise"; profile: "User"; AI chat: "Me" | Graceful but impersonal |
| Profile provider row | Shows raw email including relay strings | Confusing for Hide My Email users |

### 2.2 Apple platform constraints

| Data | First authorization | Subsequent sign-ins | Source |
|------|-------------------|---------------------|--------|
| Email (real or relay) | Yes | Yes | Identity token → `user.email` |
| Full name | Sometimes (user can edit/clear in sheet) | Never | `credential.fullName` only — **not** in JWT |
| Stable user ID | Yes | Yes | JWT `sub` / Supabase `user.id` |

Hide My Email and missing name are **independent**. A user may hide email and still share a name, or share neither.

**Cannot backfill** name from Apple for existing users unless they revoke the app under iOS Settings → Apple ID → Sign in with Apple → CediWise → Stop Using Apple ID, then sign in again. Do not surface this in normal UX.

### 2.3 Who is affected

- **New Apple sign-ins** — name lost at source if not captured on first login.
- **Existing users without names** — created via Apple, Google, or early phone flows; remain anonymous in UI.
- **Infrequent users** — stored session restores straight to home; never see `/auth/name` unless they log out and sign in again (and even then Apple/Google skip the gate today).

---

## 3. Design Decisions

### 3.1 Hide My Email — accept and use relay addresses

| Decision | Rationale |
|----------|-----------|
| Store relay email in `auth.users.email` and local storage as-is | Apple-verified, stable per app; required for auth identity |
| Use `user.id` (Supabase) / Apple `sub` as primary identity key | Never key accounts on relay string alone |
| Do not require or prompt for "real" email | Violates user's privacy choice; App Review risk |
| Profile UI: show "Private email (via Apple)" for `@privaterelay.appleid.com` | Avoid displaying `tjckvzhnty@privaterelay.appleid.com` as primary label |
| Transactional email only to relay addresses | Apple forwards to user's inbox; requires [Private Email Relay](https://developer.apple.com/help/account/capabilities/configure-private-email-relay-service) domain registration + SPF/DKIM |
| No marketing email to relay without explicit consent | Apple relay policy; deliverability risk |

### 3.2 Forward fix — capture name on first Apple sign-in

After successful `signInWithIdToken`, if `credential.fullName` is present:

```typescript
const fullName = [credential.fullName.givenName, credential.fullName.familyName]
  .filter(Boolean)
  .join(" ")
  .trim();

if (fullName) {
  await supabase.auth.updateUser({
    data: {
      full_name: fullName,
      given_name: credential.fullName.givenName ?? undefined,
      family_name: credential.fullName.familyName ?? undefined,
    },
  });
}
```

Then call `updateUser`, use the **returned** `data.user` (or refresh `getSession`) for `extractUserData` — not the pre-update `session.user` — so the first-login path stores the name locally in the same request.

Only persist `full_name` in v1 (`given_name` / `family_name` optional; `extractUserData` reads `full_name` only).

**Reference:** [Supabase Apple auth docs](https://supabase.com/docs/guides/auth/social-login/auth-apple) — name must be saved manually; identity token does not include it.

### 3.3 Unified name gate — all auth paths

Introduce a shared helper, e.g. `routeAfterAuth(stored: StoredAuthData)`, used by:

- `app/auth/index.tsx` — Google and Apple `onPress` handlers
- `app/auth/callback.tsx` — OAuth callback
- `app/auth/otp.tsx` — already routes to `/auth/name`; refactor to use shared helper
- `app/index.tsx` — session restore (critical for legacy users)

**Logic:**

```
if (!stored.user?.name?.trim()) {
  if (shouldShowNamePrompt(stored.user.id)) {
    router.replace("/auth/name");
    return;
  }
}
await onLoginSuccess(stored.user.id);
```

`shouldShowNamePrompt(userId)` returns false when the user has recently dismissed the prompt (see §3.5).

### 3.4 Name screen — soft, skippable for legacy users

`/auth/name` today is a hard gate (no skip). Extend for **returning users without names**:

| Context | Behavior |
|---------|----------|
| Fresh sign-in (phone OTP, first Apple/Google after gate) | Keep current flow: name required to continue **or** add explicit "Skip for now" — product choice below |
| Session restore / legacy catch-up | **Skippable** — "Skip for now" proceeds to `onLoginSuccess` |

**Decision (locked):** Add **"Skip for now"** on `/auth/name` for **all** providers including phone OTP. Name is optional; no `?required=1` param in v1.

**Back button:** Hide `BackButton` when the screen is shown from `routeAfterAuth` (session restore or post-login gate). When shown from OTP with `router.replace`, there is no meaningful prior screen — hide back there too. Only show back if navigated via `router.push` from profile edit (out of scope for v1 gate; profile edit has its own back).

**Copy:**

- Title: "What should we call you?"
- Subtitle: "We'll use this to personalize your experience."
- Primary: "Continue"
- Secondary: "Skip for now" (when skippable)

### 3.5 Prompt dismissal — avoid nagging

Store dismissal locally per user (no DB migration for v1):

```typescript
// AsyncStorage key: `cediwise:name_prompt_dismissed:${userId}`
// Value: ISO timestamp of last dismissal
```

`shouldShowNamePrompt(userId)`:

- Return `true` if no dismissal record exists.
- Return `false` if dismissed within last **14 days**.
- After 14 days, show the prompt **once more**; if dismissed again, suppress for another 14 days. Repeat this cycle indefinitely (at most ~2 prompts per month for chronic skippers).

This prevents every app open from showing the name screen for users who deliberately skip.

### 3.6 Legacy user remediation — segmented actions

Name is **cosmetic** in CediWise today (greeting, avatar initials, PostHog/Sentry identity, AI chat label). Remediation is progressive, not blocking.

#### Segment A — Active users (session in last 30 days, no name)

**Primary:** Session-resume name gate (§3.3) on next app open.  
**Secondary:** Optional home banner (§3.7) if they skipped the gate.

#### Segment B — Infrequent users (30+ days since last open, no name)

**In-app:** Covered when they return (same gate as Segment A).  
**Outbound (optional, manual cohort):** One push notification if Expo push token exists:

- Title: "Make CediWise yours"
- Body: "Add your name for a more personal experience."
- Deep link: `/profile/edit`

Do **not** run a drip campaign. Do **not** send marketing email to relay addresses until Private Email Relay is configured.

#### Segment C — Unreachable (no push token, won't open app)

**Action:** None. App continues to work with "User" / "CediWise" fallbacks.

#### Measurement (pre/post rollout)

Query before shipping remediation:

```sql
-- Users missing display name (adjust for your auth schema)
SELECT
  id,
  raw_app_meta_data->>'provider' AS provider,
  email,
  raw_user_meta_data->>'full_name' AS full_name,
  last_sign_in_at
FROM auth.users
WHERE COALESCE(raw_user_meta_data->>'full_name', '') = '';
```

PostHog: track `name_prompt_shown`, `name_prompt_completed`, `name_prompt_skipped`, `name_saved` with `source` (`apple_first_login` | `session_restore` | `profile_edit` | `home_banner`).

### 3.7 Optional home nudge (Phase 2)

Small dismissible card on home for users who:

- Have no `user.name`
- Dismissed name prompt within last 14 days (skipped gate)
- Have `setup_completed === true` (avoid competing with vitals discovery)

Copy: "Add your name" → `/profile/edit`  
Dismiss: hide for 30 days (separate AsyncStorage key).

**Defer to Phase 2** unless Segment A metrics show high skip rate after gate ships.

### 3.8 Profile display for Apple relay email

In `AuthProviderInfo` / profile edit provider row:

```typescript
function isApplePrivateRelayEmail(email: string): boolean {
  return email.endsWith("@privaterelay.appleid.com");
}

function formatProviderDisplayValue(info: AuthProviderInfo): string {
  if (isApplePrivateRelayEmail(info.displayValue)) {
    return "Private email (via Apple)";
  }
  return info.displayValue || "—";
}
```

Apply the formatter in **both** `getAuthProviderInfoFromApiUser` and `getAuthProviderInfoFromStoredUser` — stored-user fallback can classify relay holders as `kind: "email"`, so check the suffix on the display value, not only `kind === "apple"`.

Google and phone display values unchanged.

---

## 4. User Flows

### 4.1 New Apple user — shares name

```
Sign in with Apple
  → credential.fullName present
  → signInWithIdToken
  → updateUser({ full_name })
  → storeAuthData (with name)
  → routeAfterAuth → onLoginSuccess → home/vitals
```

### 4.2 New Apple user — Hide My Email, no name

```
Sign in with Apple
  → relay email in token; credential.fullName null/empty
  → signInWithIdToken (email stored)
  → routeAfterAuth → /auth/name (skippable)
  → Continue or Skip → onLoginSuccess
```

### 4.3 Returning Apple user

```
Session restore OR sign in again
  → name already in user_metadata → onLoginSuccess
  → no name, prompt not dismissed → /auth/name
  → no name, dismissed < 14d ago → onLoginSuccess (no prompt)
```

### 4.4 Legacy user — infrequent, returns after 60 days

```
app/index.tsx session restore
  → no name, shouldShowNamePrompt → /auth/name
  → user taps Skip → record dismissal → onLoginSuccess → home
```

---

## 5. Technical Changes

### 5.1 Files to modify

| File | Change |
|------|--------|
| `utils/auth.ts` | Persist `credential.fullName` after Apple `signInWithIdToken`; export `isApplePrivateRelayEmail(email)` helper |
| `utils/authRouting.ts` | Add `routeAfterAuth(stored)` with name gate + dismissal check |
| `utils/namePrompt.ts` (new) | `shouldShowNamePrompt`, `recordNamePromptDismissed`, AsyncStorage keys |
| `app/auth/index.tsx` | Apple/Google success → `routeAfterAuth` instead of `onLoginSuccess` |
| `app/auth/callback.tsx` | Same |
| `app/auth/otp.tsx` | Refactor to `routeAfterAuth` |
| `app/index.tsx` | Session restore → `routeAfterAuth` |
| `app/auth/name.tsx` | Add "Skip for now"; hide `BackButton` when shown from auth gate |
| `constants/analyticsEvents.ts` | Add `name_prompt_shown`, `name_prompt_completed`, `name_prompt_skipped`, `name_saved` |
| `app/profile/edit.tsx` | Relay-friendly provider display via shared formatter |
| `utils/auth.ts` (`getAuthProviderInfoFromApiUser`) | Use relay display formatter for Apple |

### 5.2 No schema migration (v1)

- Name lives in `auth.users.raw_user_meta_data.full_name` (existing).
- Prompt dismissal in AsyncStorage only.
- Optional Phase 2: `profiles.display_name` if dashboard needs queryable name separate from auth metadata.

### 5.3 Error handling

| Failure | Behavior |
|---------|----------|
| `updateUser` fails after Apple sign-in | Log error; continue sign-in; name gate will catch on `routeAfterAuth` |
| `updateUserProfileName` fails on name screen | Show existing error copy; do not navigate |
| Network loss during name save | Retry on submit; same as today |

### 5.4 Testing

| Case | Expected |
|------|----------|
| Apple first login with fullName | Name in storage and Supabase metadata |
| Apple first login without fullName | `/auth/name` shown |
| Apple Hide My Email | Relay email stored; profile shows "Private email (via Apple)" |
| Google login without name | `/auth/name` shown |
| Session restore without name | `/auth/name` shown (if not dismissed) |
| Skip on name screen | `onLoginSuccess`; dismissal recorded; no re-prompt for 14 days |
| Phone OTP without name | `/auth/name` (behavior unchanged or skippable per §3.4) |
| Returning user with name | No name screen |

Manual test on physical iOS device (Apple Sign-In does not work in Simulator per existing code).

---

## 6. Success Criteria

- [ ] New Apple sign-ins with shared name land in-app without extra step.
- [ ] New Apple sign-ins without name see `/auth/name` once per dismissal window.
- [ ] Returning users without names are prompted on session restore (not only fresh login).
- [ ] Users can skip name collection without losing app access.
- [ ] Relay emails accepted; profile does not show raw relay string as primary label.
- [ ] No regression in phone OTP or Google sign-in flows.
- [ ] Analytics events allow measuring prompt show / complete / skip rates.

---

## 7. Implementation Order

1. **`namePrompt.ts`** — dismissal storage and `shouldShowNamePrompt`
2. **`signInWithApple` name capture** — `updateUser` after `signInWithIdToken`
3. **`routeAfterAuth`** — central gate; wire auth screens + `app/index.tsx`
4. **Name screen skip** — UI + dismissal on skip
5. **Relay email display** — profile formatter
6. **Analytics events** — prompt funnel
7. **(Optional Phase 2)** Home banner nudge; one-shot push for dormant cohort

---

## 8. Out of Scope

- Requiring real email from Hide My Email users
- Apple Private Email Relay domain registration (ops task; document separately for transactional email)
- Forcing users to revoke and re-authorize Apple to recover name
- Dashboard bulk name backfill (no source data)
- Blocking budget, vitals, or payments without a name
- Android Apple Sign-In (not offered in-app today)

---

## 9. References

- Apple: [Authenticating users with Sign in with Apple](https://developer.apple.com/documentation/sign_in_with_apple/authenticating-users-with-sign-in-with-apple)
- Apple: [Configure private email relay service](https://developer.apple.com/help/account/capabilities/configure-private-email-relay-service)
- Supabase: [Login with Apple](https://supabase.com/docs/guides/auth/social-login/auth-apple)
- CediWise: `cediwise-mobile-app/utils/auth.ts` — `signInWithApple`, `extractUserData`, `updateUserProfileName`
- CediWise: `cediwise-mobile-app/docs/plans/2026-02-28-153045-auth-login-design.md` — auth routing patterns
- CediWise: `cediwise-mobile-app/app/auth/otp.tsx` — existing name gate pattern

---

_Document created: 2026-07-01. Brainstorming session: Apple Hide My Email + legacy name remediation._
