import { profileHomeState } from "../profileHomeState";

describe("profile home state", () => {
  it("keeps a timed-out unknown profile separate from first-time setup", () => {
    expect(profileHomeState({ isLoading: false, vitals: null })).toBe("unavailable");
  });

  it("offers setup to a new account that has no profile yet", () => {
    expect(profileHomeState({ isLoading: false, vitals: null, notCreated: true })).toBe("setup");
    expect(profileHomeState({ isLoading: true, vitals: null, notCreated: true })).toBe("loading");
    expect(profileHomeState({ isLoading: false, vitals: { setup_completed: true }, notCreated: true })).toBe("ready");
  });

  it("keeps loading, incomplete setup, and completed profiles distinct", () => {
    expect(profileHomeState({ isLoading: true, vitals: null })).toBe("loading");
    expect(profileHomeState({ isLoading: false, vitals: { setup_completed: false } })).toBe("setup");
    expect(profileHomeState({ isLoading: false, vitals: { setup_completed: true } })).toBe("ready");
  });
});
