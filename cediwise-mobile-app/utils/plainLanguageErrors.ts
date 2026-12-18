/**
 * Known technical failures, each said plainly with what to do next.
 * Order matters: the first match wins.
 */
const FAILURES: readonly [RegExp, string][] = [
  [/fetch failed|failed to fetch|network request failed|networkerror|unexpectedexception|could not connect|timed?\s?out|connection (?:failed|lost|refused)|offline/i,
    "Couldn't connect to CediWise. Check your connection and try again."],
  [/database error finding user/i,
    "We couldn't send your sign-in code right now. Please try again in a moment."],
  [/token has expired or is invalid|otp[_ ]?(?:has )?(?:expired|invalid)|invalid (?:otp|verification code)/i,
    "That code is wrong or has expired. Ask for a new one."],
  [/jwt (?:expired|is expired)|refresh[_ ]token|session[_ ](?:has )?(?:expired|missing|not found)|not authenticated|missing authorization|invalid or expired session/i,
    "Your sign-in has expired. Sign in again to continue."],
  [/rate[_ ]?limit|too many requests|\b429\b/i,
    "Too many tries in a row. Wait a minute, then try again."],
  [/row-level security|permission denied|not authorized|\b403\b/i,
    "Your account can't do that. Sign out, sign back in and try again."],
  [/duplicate key|already exists|23505/i,
    "That's already saved, so nothing new was added."],
  [/no space left|disk is full|quota ?exceeded(?:error)?|SQLITE_FULL/i,
    "Your phone is low on storage. Free some space, then try again."],
  [/non-2xx|internal server error|service unavailable|bad gateway|database error|\b50[0234]\b(?!\.\d)/i,
    "CediWise had a problem on our side. Try again in a minute."],
];

/** Hide runtime, network and server details while keeping messages written for people. */
export function getPlainLanguageErrorDescription(description?: string): string | undefined {
  if (description === undefined) return undefined;
  return FAILURES.find(([pattern]) => pattern.test(description))?.[1] ?? description;
}
