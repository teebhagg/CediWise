import { isOnline } from "../connectivity";
import { subscribeBackendReachable } from "../connectivityProbe";

let appStateListener: (state: string) => void = () => {};
const removeAppState = jest.fn();

jest.mock("react-native", () => ({
  AppState: {
    currentState: "active",
    addEventListener: (_: string, listener: (state: string) => void) => {
      appStateListener = listener;
      return { remove: removeAppState };
    },
  },
}));
jest.mock("../connectivity", () => ({ isOnline: jest.fn() }));

const probe = isOnline as jest.Mock;

describe("shared backend probe", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    probe.mockReset().mockResolvedValue(true);
    removeAppState.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it("probes once per interval however many screens subscribe", async () => {
    const stops = [1, 2, 3, 4].map(() => subscribeBackendReachable(() => {}));
    await jest.advanceTimersByTimeAsync(60_000);
    expect(probe).toHaveBeenCalledTimes(3); // start, 30 s, 60 s
    stops.forEach((stop) => stop());
    await jest.advanceTimersByTimeAsync(120_000);
    expect(probe).toHaveBeenCalledTimes(3);
    expect(removeAppState).toHaveBeenCalledTimes(1);
  });

  it("gives a late subscriber the last result without probing again", async () => {
    const stopFirst = subscribeBackendReachable(() => {});
    await jest.advanceTimersByTimeAsync(0);
    const late = jest.fn();
    const stopLate = subscribeBackendReachable(late);
    expect(late).toHaveBeenCalledWith(true);
    expect(probe).toHaveBeenCalledTimes(1);
    stopFirst();
    stopLate();
  });

  it("stops in the background and checks at once on return", async () => {
    const stop = subscribeBackendReachable(() => {});
    await jest.advanceTimersByTimeAsync(0);
    appStateListener("background");
    await jest.advanceTimersByTimeAsync(300_000);
    expect(probe).toHaveBeenCalledTimes(1);
    appStateListener("active");
    await jest.advanceTimersByTimeAsync(0);
    expect(probe).toHaveBeenCalledTimes(2);
    stop();
  });

  it("retries faster while the backend is unreachable", async () => {
    probe.mockResolvedValue(false);
    const listener = jest.fn();
    const stop = subscribeBackendReachable(listener);
    await jest.advanceTimersByTimeAsync(10_000);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(false);
    stop();
  });

  it("never runs two probes at once, and rechecks when asked mid-probe", async () => {
    let finish: (value: boolean) => void = () => {};
    probe.mockReturnValueOnce(new Promise<boolean>((resolve) => (finish = resolve)));
    const listener = jest.fn();
    const stop = subscribeBackendReachable(listener);
    appStateListener("background");
    appStateListener("active");
    expect(probe).toHaveBeenCalledTimes(1);
    finish(false); // stale: started before the app was backgrounded
    await jest.advanceTimersByTimeAsync(0);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(listener.mock.calls).toEqual([[true]]);
    stop();
  });

  it("drops a result that arrives after every subscriber left", async () => {
    let finish: (value: boolean) => void = () => {};
    probe.mockReturnValueOnce(new Promise<boolean>((resolve) => (finish = resolve)));
    subscribeBackendReachable(() => {})();
    finish(false);
    await jest.advanceTimersByTimeAsync(0);
    probe.mockReturnValue(new Promise<boolean>(() => {}));
    const first = jest.fn();
    const second = jest.fn();
    subscribeBackendReachable(first);
    subscribeBackendReachable(second);
    expect(second).not.toHaveBeenCalled();
  });
});
