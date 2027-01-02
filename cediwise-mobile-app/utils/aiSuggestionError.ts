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

/**
 * supabase-js puts the failed HTTP response on `error.context`. Our function returns `error`;
 * the Supabase gateway returns `message`. Fall back to the HTTP status so the cause is visible.
 */
export async function readServerErrorCode(error: unknown): Promise<string | null> {
  const context = (error as { context?: Response } | null)?.context;
  if (!context || typeof context.json !== "function") return null;
  try {
    const body = (await context.json()) as { error?: unknown; message?: unknown };
    if (typeof body?.error === "string") return body.error;
    if (typeof body?.message === "string") return `http_${context.status}_${body.message}`.slice(0, 80);
    return `http_${context.status}`;
  } catch {
    return `http_${context.status}`;
  }
}
