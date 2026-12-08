import { OFFLINE_PULL_REFRESH_DESCRIPTION, OFFLINE_PULL_REFRESH_TITLE, runPullRefresh } from "../pullRefreshGuard";

function deps() {
  return { notifyOffline: jest.fn(), stopSpinner: jest.fn() };
}

describe("runPullRefresh", () => {
  it("does not sync offline, tells the user why, and stops the spinner", () => {
    const d = deps();
    const onRefresh = jest.fn();

    runPullRefresh(false, onRefresh, d);

    expect(onRefresh).not.toHaveBeenCalled();
    expect(d.notifyOffline).toHaveBeenCalledWith(OFFLINE_PULL_REFRESH_TITLE, OFFLINE_PULL_REFRESH_DESCRIPTION);
    expect(d.stopSpinner).toHaveBeenCalledTimes(1);
  });

  it("refreshes when online without any offline message", () => {
    const d = deps();
    const onRefresh = jest.fn();

    runPullRefresh(true, onRefresh, d);

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(d.notifyOffline).not.toHaveBeenCalled();
    expect(d.stopSpinner).not.toHaveBeenCalled();
  });

  it("refreshes while connectivity is still unknown", () => {
    const d = deps();
    const onRefresh = jest.fn();

    runPullRefresh(null, onRefresh, d);

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(d.notifyOffline).not.toHaveBeenCalled();
  });

  it("does nothing when a screen has no refresh handler", () => {
    const d = deps();

    expect(() => runPullRefresh(true, undefined, d)).not.toThrow();
    expect(d.notifyOffline).not.toHaveBeenCalled();
  });

  it("states that sync needs internet connectivity", () => {
    expect(OFFLINE_PULL_REFRESH_DESCRIPTION).toMatch(/internet connectivity/i);
  });
});
