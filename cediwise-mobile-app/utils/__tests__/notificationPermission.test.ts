import {
  getNotificationPermissionCopy,
  toNotificationPermissionState,
} from "@/utils/notificationPermission";

describe("notification permission presentation", () => {
  it("reports granted permission", () => {
    expect(toNotificationPermissionState({ granted: true, status: "granted" })).toBe("allowed");
    expect(getNotificationPermissionCopy("allowed")).toBe("System permission: Allowed.");
  });

  it("distinguishes a permission that has not been requested", () => {
    expect(
      toNotificationPermissionState({
        granted: false,
        status: "undetermined",
        canAskAgain: true,
      }),
    ).toBe("not_requested");
  });

  it("reports a denied permission with the device-settings recovery", () => {
    expect(
      toNotificationPermissionState({ granted: false, status: "denied", canAskAgain: false }),
    ).toBe("denied");
    expect(getNotificationPermissionCopy("denied")).toContain("device Settings");
  });

  it("does not claim a permission state when the OS response is unknown", () => {
    expect(toNotificationPermissionState({ granted: false })).toBe("unavailable");
  });
});
