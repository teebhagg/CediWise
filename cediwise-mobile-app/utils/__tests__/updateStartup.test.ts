import {
  canReleaseUpdateStartup,
  getUpdateStartupPresentation,
  shouldApplyCachedUpdatePolicy,
  shouldApplyLateUpdatePolicy,
  startOptionalUpdateCheck,
} from "../updateStartup";

describe("update policy startup gate", () => {
  it("keeps navigation hidden while no cached decision or remote result exists", () => {
    expect(
      canReleaseUpdateStartup({
        hasCachedMandatoryDecision: false,
        policyCheckSettled: false,
      }),
    ).toBe(false);
  });

  it("shows a cached mandatory gate without waiting for the network", () => {
    expect(
      canReleaseUpdateStartup({
        hasCachedMandatoryDecision: true,
        policyCheckSettled: false,
      }),
    ).toBe(true);
  });

  it("releases startup at once for a decision confirmed earlier on this device", () => {
    expect(
      canReleaseUpdateStartup({
        hasCachedMandatoryDecision: false,
        hasCachedDecision: true,
        policyCheckSettled: false,
      }),
    ).toBe(true);
  });

  it("allows normal use after the bounded remote check settles without a gate", () => {
    expect(
      canReleaseUpdateStartup({
        hasCachedMandatoryDecision: false,
        policyCheckSettled: true,
      }),
    ).toBe(true);
  });

  it("mounts saved-session routing under a blocking, inaccessible update gate", () => {
    expect(getUpdateStartupPresentation(false)).toEqual({
      mountNavigation: true,
      blockNavigation: true,
    });
  });

  it("releases the update gate only after its policy decision is ready", () => {
    expect(getUpdateStartupPresentation(true)).toEqual({
      mountNavigation: true,
      blockNavigation: false,
    });
  });

  it("does not reapply a cached update after a newer server decision", () => {
    expect(shouldApplyCachedUpdatePolicy({
      active: true,
      hasCachedPolicy: true,
      policyConfirmed: true,
    })).toBe(false);
    expect(shouldApplyCachedUpdatePolicy({
      active: true,
      hasCachedPolicy: true,
      policyConfirmed: false,
    })).toBe(true);
  });

  it("applies a late policy only when it is timed out, current, and mounted", () => {
    expect(shouldApplyLateUpdatePolicy({ didTimeOut: true, requestGeneration: 1, latestAppliedGeneration: 0, isMounted: true })).toBe(true);
    expect(shouldApplyLateUpdatePolicy({ didTimeOut: false, requestGeneration: 1, latestAppliedGeneration: 0, isMounted: true })).toBe(false);
    expect(shouldApplyLateUpdatePolicy({ didTimeOut: true, requestGeneration: 1, latestAppliedGeneration: 2, isMounted: true })).toBe(false);
    expect(shouldApplyLateUpdatePolicy({ didTimeOut: true, requestGeneration: 1, latestAppliedGeneration: 0, isMounted: false })).toBe(false);
  });

  it("does not wait for an optional platform update flow", () => {
    const unresolvedUpdateFlow = new Promise<void>(() => {});

    expect(startOptionalUpdateCheck(() => unresolvedUpdateFlow)).toBeUndefined();
  });

  it("reports an optional update failure without rejecting startup", async () => {
    const failure = new Error("Play update unavailable");
    const report = jest.fn();

    startOptionalUpdateCheck(() => Promise.reject(failure), report);
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(report).toHaveBeenCalledWith(failure);
  });
});
