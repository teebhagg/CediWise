let authSessionEpoch = 0;
let authSessionExplicitlyInvalidated = false;

export function getAuthSessionEpoch(): number {
  return authSessionEpoch;
}

export function isAuthSessionEpochCurrent(expectedEpoch: number): boolean {
  return authSessionEpoch === expectedEpoch;
}

export function isAuthSessionExplicitlyInvalidated(): boolean {
  return authSessionExplicitlyInvalidated;
}

export function invalidateAuthSessionState(): void {
  authSessionEpoch += 1;
  authSessionExplicitlyInvalidated = true;
}

export function markAuthSessionStateAuthenticated(): void {
  authSessionEpoch += 1;
  authSessionExplicitlyInvalidated = false;
}
