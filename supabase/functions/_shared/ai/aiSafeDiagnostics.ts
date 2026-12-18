const SAFE_ERROR_NAMES = new Set([
  "AbortError",
  "NotFoundError",
  "RangeError",
  "SyntaxError",
  "TimeoutError",
  "TypeError",
]);

/** Keep logs useful without forwarding exception messages that may contain user data. */
export function safeAIErrorName(error: unknown): string {
  if (!(error instanceof Error)) return "UnknownError";
  return SAFE_ERROR_NAMES.has(error.name) ? error.name : "Error";
}
