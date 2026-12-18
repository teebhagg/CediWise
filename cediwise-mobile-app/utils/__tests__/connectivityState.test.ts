import { combineConnectivity } from "../connectivityState";

describe("combineConnectivity", () => {
  it("is online only when the device network and the backend are both reachable", () => {
    expect(combineConnectivity(true, true)).toBe(true);
  });

  it("is offline when the device has a network but the backend cannot be reached", () => {
    expect(combineConnectivity(true, false)).toBe(false);
  });

  it("is offline when the device has no network", () => {
    expect(combineConnectivity(false, true)).toBe(false);
    expect(combineConnectivity(false, null)).toBe(false);
  });

  it("stays unknown until either signal has reported", () => {
    expect(combineConnectivity(null, null)).toBeNull();
    expect(combineConnectivity(true, null)).toBeNull();
  });
});
