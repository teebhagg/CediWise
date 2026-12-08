# iOS Debt cold-start, zero-interest render, and overlap fix

**Checked:** 2026-11-26 23:12 UTC (Africa/Accra)  
**Device:** iPhone 17 Pro Simulator, iOS 26.3 runtime  
**App:** CediWise 0.3.2 / build 1, Debug development client with the current Metro bundle  
**Backend:** Docker-local Supabase only  
**Evidence class:** focused automated checks and visible simulator captures; not Computer Use and not release sign-off

## Findings and changes

- A cold deep link to `/debt-dashboard` could race authentication and tier lookup, then redirect a valid account to Budget. Tier readiness now includes auth state, request state, and the user ID whose tier was resolved. Stale requests cannot overwrite a newer account's tier. Debt redirects only after the signed-in account's check settles.
- A local renderer diagnostic identified the Debt card warning as raw text `0`. `debt.interestRate && (...)` returned the number itself for a zero-APR debt. The view now formats finite rates as text, including `0.0% APR`; absent or invalid rates are omitted. The temporary diagnostic change to `node_modules/react-native/Libraries/Renderer/implementations/ReactFabric-dev.js` was restored byte-for-byte before the final reload.
- The floating debt AI button covered payoff details. It was moved into the scroll content as a HeroNative secondary action labeled **Ask about debt payoff**, keeping the debt values unobstructed.

The Docker-local `public.debts` table contains four fixture debts, one with a zero interest rate and none with a null rate. The check was aggregate-only; no user IDs or row contents were exported.

## Verification

- Cold-restarted the simulator app, connected it to the local Metro bundle, and opened `/debt-dashboard` by deep link. The route remained on Debt while account and tier state resolved, then rendered the fixture dashboard. This is a shell-driven visible render check, not a tap or Computer Use pass.
- The immediate post-link capture shows a loading indicator under the Debt header rather than a premature redirect; the settled capture shows the authorized fixture dashboard. The plain-language loading label was added afterward, but the subsequent simulator captures moved through the transient state before the label could be observed, so that label remains source-verified only.
- The final screenshot shows the debt assistant action in the list header and no floating control over the debt card. The specific zero-APR record is outside the captured viewport; its formatter is covered by a focused unit test and the local fixture count.
- No new `Text strings must be rendered within a <Text>` log event appeared after the cold reload. The earlier event and its owner trace were from the pre-fix simulator process.
- Jest: 9 focused tests passed across tier-gate and debt-presentation suites. Focused ESLint passed. `npx tsc --noEmit --pretty false` passed. Scoped `git diff --check` passed.
- No touch, scroll, back-gesture, assistant-open, or modal interaction was performed because Computer Use is unavailable in this session. The four required UI runs per feature remain blocked or pending.

## Captures

- [Before: runtime warning and floating overlap](2026-11-26-ios-debt-render-warning-before-fix.png) — SHA-256 `294f8a827acaa16746f1aca7fdc9bdef7fe18be9fdf6b6a0addf643fe3dd360f`
- [Cold-load gate state](2026-11-26-ios-debt-tier-loading-state.png) — SHA-256 `cc3063b5b1c418f32efdd7a281bd38f703012b08a3bfbf8af0c353cbfd0887ed`
- [After: settled Debt route with non-overlapping assistant action](2026-11-26-ios-debt-after-fixes.png) — SHA-256 `eeecbbd655299fec9ff2c9c92c488f33bdfd07f3014439f465adef6441a278fe`
