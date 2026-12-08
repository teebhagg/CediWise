const NETWORK_FAILURE = /fetch failed|failed to fetch|network request failed|networkerror|unexpectedexception|could not connect|timed?\s?out|connection (?:failed|lost|refused)|offline/i;
const AUTH_BACKEND_FAILURE = /database error finding user|database error|internal server error/i;

/** Hide runtime/network details in user-facing error toasts while preserving actionable domain errors. */
export function getPlainLanguageErrorDescription(description?: string): string | undefined {
  if (description === undefined) return undefined;
  if (NETWORK_FAILURE.test(description)) {
    return "Couldn't connect to CediWise. Check your connection and try again.";
  }
  if (AUTH_BACKEND_FAILURE.test(description)) {
    return "We couldn't send your sign-in code right now. Please try again in a moment.";
  }
  return description;
}
