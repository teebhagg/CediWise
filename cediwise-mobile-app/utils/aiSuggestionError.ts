const SAFE_LOCAL_MESSAGES = new Set([
  "auth_not_configured",
  "invalid_salary",
]);

/** Return a stable diagnostic category without forwarding arbitrary error text. */
export function getAISuggestionErrorCategory(error: unknown): string {
  if (!(error instanceof Error)) return "request_failed";
  if (SAFE_LOCAL_MESSAGES.has(error.message)) return error.message;
  if (error.name === "AbortError") return "timeout";
  return "request_failed";
}

export const getAIErrorCategory = getAISuggestionErrorCategory;
