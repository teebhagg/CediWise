export type AuthIdentityRecord = {
  id?: string;
  identity_id?: string;
  identity_data?: { sub?: unknown };
  provider: string;
};

export type ExistingProviderIdentity = "not-linked" | "same-identity" | "different-identity";

function subjectOf(identity: AuthIdentityRecord): string | null {
  const value = identity.identity_data?.sub ?? identity.identity_id ?? identity.id;
  return typeof value === "string" ? value : null;
}

/**
 * Classify a provider already attached to the current user. Unknown or
 * different subjects fail closed instead of being treated as an idempotent retry.
 */
export function classifyExistingProviderIdentity(
  identities: readonly AuthIdentityRecord[],
  provider: string,
  expectedSubject: string,
): ExistingProviderIdentity {
  const matchingProvider = identities.filter((identity) => identity.provider === provider);
  if (matchingProvider.length === 0) return "not-linked";
  return matchingProvider.some((identity) => subjectOf(identity) === expectedSubject)
    ? "same-identity"
    : "different-identity";
}

/** Require the initiating, active, and returned user IDs to remain identical. */
export function identityLinkUserMatches(
  initiatingUserId: string,
  activeUserId: string | null,
  returnedUserId?: string | null,
): boolean {
  return Boolean(
    initiatingUserId &&
      activeUserId === initiatingUserId &&
      (returnedUserId === undefined || returnedUserId === initiatingUserId),
  );
}

let authSessionQueue = Promise.resolve();

/** Serializes every auth session mutation, refresh and provider-link commit. */
export async function runExclusiveAuthSessionOperation<T>(work: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const previous = authSessionQueue;
  authSessionQueue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

export const runExclusiveProviderLink = runExclusiveAuthSessionOperation;

export function isGoogleSignInSuccess<T extends { type: string }>(
  response: T | null | undefined,
): response is T & { type: "success" } {
  return response?.type === "success";
}
