/** Preserve punctuation for strict parsers when an input opts out of forgiving formatting. */
export function normalizeSalaryInput(text: string, preserveRawText = false): string {
  return preserveRawText ? text : text.replace(/[,₵\s]/g, "");
}
