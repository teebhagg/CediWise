import {
  getAuthSessionEpoch,
  invalidateAuthSessionState,
  isAuthSessionEpochCurrent,
  isAuthSessionExplicitlyInvalidated,
  markAuthSessionStateAuthenticated,
} from "../authSessionPolicy";

describe("auth session generation policy", () => {
  it("invalidates in-flight auth work when logout starts", () => {
    const attemptEpoch = getAuthSessionEpoch();
    invalidateAuthSessionState();
    expect(isAuthSessionEpochCurrent(attemptEpoch)).toBe(false);
    expect(isAuthSessionExplicitlyInvalidated()).toBe(true);
  });

  it("allows a new authenticated session to supersede the old generation", () => {
    const previousEpoch = getAuthSessionEpoch();
    markAuthSessionStateAuthenticated();
    const currentEpoch = getAuthSessionEpoch();
    expect(currentEpoch).toBeGreaterThan(previousEpoch);
    expect(isAuthSessionEpochCurrent(currentEpoch)).toBe(true);
    expect(isAuthSessionEpochCurrent(previousEpoch)).toBe(false);
    expect(isAuthSessionExplicitlyInvalidated()).toBe(false);
  });
});
