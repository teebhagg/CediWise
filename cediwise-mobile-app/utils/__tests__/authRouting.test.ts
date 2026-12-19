const mockReplace = jest.fn();
const mockCapture = jest.fn();
const mockGetPostAuthRoute = jest.fn();

jest.mock("expo-router", () => ({
  router: { replace: mockReplace, dismissAll: jest.fn(), dismissTo: jest.fn() },
}));
jest.mock("@/utils/analytics/posthogClientRef", () => ({
  getPostHogOptional: () => ({ capture: mockCapture }),
}));
jest.mock("@/utils/profileVitals", () => ({ getPostAuthRoute: mockGetPostAuthRoute }));
jest.mock("@/services/notifications", () => ({
  setPendingNotificationRoute: jest.fn(),
  shouldShowNotificationPermissionGate: jest.fn(),
}));

// eslint-disable-next-line import/first -- Jest mock factories must precede runtime imports.
import { onLoginSuccess } from "../authRouting";
// eslint-disable-next-line import/first -- Jest mock factories must precede runtime imports.
import { shouldShowNotificationPermissionGate } from "@/services/notifications";

describe("post-login onboarding order", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetPostAuthRoute.mockResolvedValue("/vitals");
  });

  it("routes directly to setup before asking for optional notifications", async () => {
    await onLoginSuccess("user-1");

    expect(mockGetPostAuthRoute).toHaveBeenCalledWith("user-1");
    expect(mockReplace).toHaveBeenCalledWith("/vitals");
    expect(shouldShowNotificationPermissionGate).not.toHaveBeenCalled();
    expect(mockCapture).toHaveBeenCalled();
  });
});

describe("post-login history", () => {
  it("drops sign-in screens before showing the signed-in route", async () => {
    const { router } = jest.requireMock("expo-router");
    router.canDismiss = jest.fn(() => true);
    mockGetPostAuthRoute.mockResolvedValue("/(tabs)/(home)");
    await onLoginSuccess("user-1");
    expect(router.dismissAll).toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/(home)");
  });
});

describe("post-login after the caller gave up", () => {
  it("does not move the user when the server answers late", async () => {
    jest.clearAllMocks();
    mockGetPostAuthRoute.mockResolvedValue("/vitals");
    await onLoginSuccess("user-1", () => false);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockCapture).not.toHaveBeenCalled();
  });
});
