import { advanceLaunchGate, isAppTreeMounted, type LaunchGate } from "../../components/launch/launchMountGate";

describe("launch mount gate", () => {
  it("keeps the heavy app tree unmounted until the launch overlay has painted", () => {
    const start: LaunchGate = "waiting";
    expect(isAppTreeMounted(start)).toBe(false);
  });

  it("mounts the app tree once the overlay reports it is visible", () => {
    const next = advanceLaunchGate("waiting", "overlayVisible");
    expect(next).toBe("overlayPainted");
    expect(isAppTreeMounted(next)).toBe(true);
  });

  it("stays painted on repeated overlay callbacks", () => {
    expect(advanceLaunchGate("overlayPainted", "overlayVisible")).toBe("overlayPainted");
  });
});
