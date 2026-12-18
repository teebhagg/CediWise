import {
  classifyExistingProviderIdentity,
  isGoogleSignInSuccess,
  identityLinkUserMatches,
  runExclusiveAuthSessionOperation,
} from "../authIdentityPolicy";

describe("auth provider identity-link policy", () => {
  const identities = [
    { provider: "phone", identity_id: "+233200000001" },
    { provider: "google", identity_data: { sub: "google-sub-1" } },
  ] as const;

  it("recognizes retry after the exact identity was already linked", () => {
    expect(classifyExistingProviderIdentity(identities, "google", "google-sub-1")).toBe("same-identity");
  });

  it("rejects a different identity already connected for that provider", () => {
    expect(classifyExistingProviderIdentity(identities, "google", "google-sub-2")).toBe("different-identity");
  });

  it("allows linking when no identity for the provider exists", () => {
    expect(classifyExistingProviderIdentity(identities, "apple", "apple-sub-1")).toBe("not-linked");
  });

  it("fails closed when the active account changes before or after linking", () => {
    expect(identityLinkUserMatches("user-1", "user-2", "user-1")).toBe(false);
    expect(identityLinkUserMatches("user-1", "user-1", "user-2")).toBe(false);
    expect(identityLinkUserMatches("user-1", null)).toBe(false);
  });

  it("accepts only the same active and returned account", () => {
    expect(identityLinkUserMatches("user-1", "user-1", "user-1")).toBe(true);
    expect(identityLinkUserMatches("user-1", "user-1")).toBe(true);
  });

  it("does not treat a canceled Google response as a selected identity", () => {
    expect(isGoogleSignInSuccess({ type: "cancelled" })).toBe(false);
    expect(isGoogleSignInSuccess({ type: "success", data: { user: { id: "selected" } } })).toBe(true);
  });

  it("serializes session transitions that start before or during provider linking", async () => {
    const calls: string[] = [];
    let releaseRefresh!: () => void;
    const refresh = runExclusiveAuthSessionOperation(() => new Promise<void>((resolve) => {
      calls.push("refresh-start");
      releaseRefresh = resolve;
    }));
    const link = runExclusiveAuthSessionOperation(async () => { calls.push("link"); });
    await Promise.resolve();
    expect(calls).toEqual(["refresh-start"]);
    releaseRefresh();
    await Promise.all([refresh, link]);
    expect(calls).toEqual(["refresh-start", "link"]);

    calls.length = 0;
    let releaseLink!: () => void;
    const activeLink = runExclusiveAuthSessionOperation(() => new Promise<void>((resolve) => {
      calls.push("link-start");
      releaseLink = resolve;
    }));
    const logout = runExclusiveAuthSessionOperation(async () => { calls.push("logout"); });
    await Promise.resolve();
    expect(calls).toEqual(["link-start"]);
    releaseLink();
    await Promise.all([activeLink, logout]);
    expect(calls).toEqual(["link-start", "logout"]);
  });
});
