# iOS batch expense layout fix — 2026-11-26

## Source change

`components/BatchTransactionModal.tsx` now keeps the Save All HeroNative button in a fixed sheet footer while the entry form and draft history scroll. The explicit emerald background override was removed from the disabled Save All control; this override appeared as a second rectangular layer in the user-provided iPhone screenshots.

## Checks

- `npx tsc --noEmit` — passed.
- Focused ESLint for `BatchTransactionModal.tsx`, `PrimaryButton.tsx`, and `CustomBottomSheet.tsx` — passed.
- Full mobile Jest — 96 suites and 1,045 tests passed.
- Xcode Release arm64 simulator build — passed with Sentry upload disabled; app version `0.3.2`, build `1`.
- Candidate executable SHA-256: `74cbb095b5f17f2270fe83f045ddab246ca1565779ef5cd88926ce2f388be4d1`.
- Installed and launched bundle `com.cediwise.app` on iPhone 17 Pro simulator, iOS 26.3, UDID `9532A70C-5687-4631-8F18-98EEA26171E8`.

## Runtime evidence and limit

The installed candidate opened the Expenses route via `cediwisemobileapp://expenses`. Static capture: [Expenses route after install](2026-11-26-ios-expenses-after-batch-fix-route.png), SHA-256 `e18e8fedc086c5d002d2d187c17e8c0d0dc3baaa34527b6b9aac4d71e1cc3af5`.

The route displayed “No budget cycle set. Set up your budget first.” The batch sheet could not be opened from this account. Docker Supabase was not reachable at `127.0.0.1:54321`, and `docker ps` did not return, so no local fixture/setup mutation was attempted. The approved Computer Use plugin is not exposed in this session; no visible taps, keyboard interaction, dismissal gesture, or batch-save flow were exercised. The screenshot confirms the app candidate is live, but does not verify the changed sheet rendering.
