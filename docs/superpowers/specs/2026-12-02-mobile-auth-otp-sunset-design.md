# Mobile OTP Sunset and Account Recovery Design

**Status:** Approved design; independent spec review passed on 2026-12-02
**Last reviewed:** 2026-12-02
**Timezone:** Africa/Accra (Ghana time, UTC+0)

## Goal

Retire mobile phone OTP login on a predictable schedule while giving existing phone-authenticated users time and clear guidance to add a recovery identity. The replacement recovery identities are Google and Apple, linked to the user's existing CediWise account.

## Dates and behavior

- **2026-12-25:** Start showing the transition notice in the mobile app and on the public website.
- **Through 2027-01-31:** Keep phone OTP sign-in available. The notice explains that phone OTP will end on 2027-02-01 and encourages users to link Google or Apple for recovery.
- **From 2027-02-01:** New mobile app source no longer offers phone OTP login. Google and Apple sign-in remain available according to each platform's supported native flow. An already-authenticated phone user may still link a provider after the cutoff, provided the same account has a valid session; phone OTP cannot issue a new session after cutoff. A valid existing refresh credential may refresh only its same existing account session under normal Supabase rules.
- Dates are interpreted in Africa/Accra. The implementation must make the date decision deterministic and test both sides of each boundary.

## User and account behavior

1. A user who is signed in with phone OTP can link a Google identity and, where the current app supports it, an Apple identity from account security settings.
2. Linking must preserve the current Supabase user ID and all records owned by that ID. Linking is not account merging or migration.
3. If the identity is already linked to a different Supabase user, linking fails without changing either account. Show a clear recovery/support path; do not silently merge accounts or reassign records.
4. Users can dismiss the reminder for the current app session. It may reappear on a later launch until a provider is linked. During the transition it explains the OTP cutoff; after cutoff it becomes a recovery reminder for signed-in phone-only users. Dismissal must not disable access to account security settings or prevent linking later.
5. Provider cancellation, network error, or provider/configuration error does not alter account ownership and gives a retry path. A still-valid refresh credential may refresh only the same account session. If a valid session cannot be restored, direct the user to provider sign-in or the documented support recovery path; do not claim the expired session remains active.
6. The public website notice is informational. It must not suggest that the website currently supports account sign-in or account linking unless that separate capability is verified and implemented.
7. After cutoff, any signed-out user can open a generic recovery screen that explains available Google/Apple sign-in and support without assuming or revealing the account's prior sign-in method. A phone-only user is not offered OTP or an ownership bypass. A signed-in phone-only user can link Google or Apple from account security while that same account session remains valid. If the session has expired, attempt a normal same-user refresh with a valid refresh credential; if that fails, the user must use an available provider identity or the documented support recovery path; do not mint a session based only on a phone number or client claim.
8. If the active account changes, the session expires, or a link response is ambiguous, fail closed: verify the current session/user before retrying and never attach an identity to a different account. A safe retry must first query linked identities to avoid duplicate side effects.

## Product surfaces

- Current native sign-in support matrix from source: Google on iOS and Android; Apple through the native sign-in sheet on iOS only. Do not present Apple linking on Android unless a separately verified flow is implemented. Validate that the linking flow works on each listed platform before the announcement directs users to it.
- Mobile: a dated transition notice for phone-only users, a persistent account-security entry point to link a provider, and explicit success/failure states. Before showing a notice that directs users to linking, verify that linking is available on that installed app/platform. If it is unavailable, show the dates and a support/recovery route without promising a linking action. After cutoff, signed-out phone-only users see the support/recovery state; signed-in users retain the link-provider action.
- Public website: an announcement beginning 2026-12-25 that explains the dates and directs users to the mobile app's account security flow only after the flow is verified in a distributed mobile build on supported platforms. If not yet available, the notice must give a support/recovery route and avoid promising availability. Reuse the existing announcement route/pattern where suitable.
- At or after the cutoff, update user-facing privacy/authentication copy that describes SMS OTP so it matches actual behavior.

## Technical boundaries and rollout gates

- Use the installed Supabase Auth identity-linking API with the native Google/Apple ID token flow. Linking must be initiated for the currently authenticated user, and the returned identity/user must be checked against that same user ID.
- Supabase documents manual identity linking as beta and requiring project configuration. Local source changes cannot establish that the hosted project has this capability enabled; validate project configuration before claiming linking works in production.
- The mobile app currently calls `auth-phone-firebase`, but no matching function source exists in this repository. The canonical backend owner/source must be identified before the server-side cutoff can be implemented. A local UI cutoff alone does not prevent older app versions from calling the function.
- The server must reject OTP sends and all OTP verification/session-issuance attempts from 2027-02-01 using a server-controlled date and must not rely on client-supplied dates. A challenge issued before midnight cannot be exchanged for a new session after cutoff. Existing valid sessions are not invalidated by this cutoff. This is a release gate. Do not claim the OTP sunset is enforced until the canonical function and every relevant verification/exchange path are updated and deployed to the verified project.
- This design does not authorize changing hosted Supabase provider settings, applying migrations, deploying functions, or modifying production data.
- No schema change is expected. If implementation proves a schema change is required, stop and obtain the required approval before proceeding.

## Privacy and accessibility

- Do not log provider ID tokens, access tokens, phone numbers, or raw auth errors.
- Present provider-specific errors in plain language without exposing secrets or internal details.
- Make the reminder, link controls, status, and errors accessible to screen readers and usable with large text and keyboard/switch navigation where applicable.
- Preserve existing privacy and retention promises; update only inaccurate OTP descriptions as needed.

## Acceptance criteria

- The transition notice is absent before 2026-12-25 and present from 2026-12-25 through 2027-01-31. Each surface directs to provider linking only after that flow is verified on the target platform/build; otherwise it shows support/recovery guidance. The new mobile source does not offer OTP from 2027-02-01, while distributed older builds are handled by server enforcement.
- Phone OTP remains usable through 2027-01-31 in the supported version and does not disappear early.
- A successful Google/Apple link retains the exact existing Supabase user ID and can be used to authenticate back into that same account. If the server completes a link but the client loses the response, a retry checks current identities: same identity on the same user is treated as success; identity on another user is rejected.
- Duplicate identity, cancellation, offline/network failure, expired session, account switching, ambiguous link response, and provider/configuration errors do not merge, overwrite, or attach to another account; each has a clear retry/support outcome. A valid refresh credential may refresh only the same account session; if refresh fails, require provider sign-in or documented support recovery. OTP cannot issue sessions after cutoff.
- Website announcement is accurate and does not imply website authentication support.
- Server-side cutoff is implemented in the canonical OTP send and verification/session-issuance paths, uses server time, and is verified before rollout. OTP sends/verification/session issuance succeed before cutoff; a pre-issued OTP cannot create a session after cutoff; all post-cutoff OTP sends and exchanges fail; already-valid sessions continue to work.
- Privacy/authentication copy agrees with the actual post-cutoff behavior.

## Verification plan

1. Unit-test date boundary logic for 2026-12-24/25, 2027-01-31/2027-02-01 in Africa/Accra, including UTC conversion and injectable clock behavior.
2. Exercise local auth linking for Google on iOS and Android and Apple on iOS in each supported build, confirming the Supabase user ID before and after link and after a fresh sign-in. Record unsupported platform/provider combinations and verify they do not promise a link action.
3. Verify a provider identity already attached to another account is rejected without data changes.
4. Verify provider cancellation, network loss, expired session, account switching, ambiguous link response, and server/configuration errors never change ownership; valid refresh credentials may refresh only the same account session; if refresh fails, show provider sign-in/support recovery. Simulate a completed server link with a lost client response and verify an idempotent retry detects the already-linked identity on the same account.
5. Verify dismissal lasts only for the current app session, the notice returns on a later launch until linked/cutoff, and account security remains accessible; inspect screen reader labels and large-text layout.
6. Verify website announcement visibility at the specified start date and its destination/copy.
7. Verify the canonical backend allows OTP sends and verification through 2027-01-31; rejects sends and verification/session issuance from 2027-02-01, including exchange of a pre-cutoff challenge and requests from an older client; and leaves already-valid sessions usable. This check cannot be completed until canonical function source and an authorized non-production target are available.
8. Keep local source/build, simulator/device, deployment, and production-runtime evidence separate. Do not label a blocked external gate as passed.

## Out of scope

- Automatic account merging, data transfer, or reassignment.
- Removing phone numbers from accounts or changing account identifiers.
- Disabling OTP before 2027-02-01.
- Adding web login or web identity linking.
- Changing provider settings, applying migrations, deploying, or editing production data as part of this local implementation task.
