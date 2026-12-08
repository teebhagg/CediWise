export function getExpenseFormActionLayout(keyboardVisible: boolean) {
  return { marginTop: keyboardVisible ? 16 : ("auto" as const) };
}
