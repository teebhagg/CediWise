jest.mock("react-native", () => ({
  Platform: { OS: "android" },
  PermissionsAndroid: {
    PERMISSIONS: { READ_SMS: "READ_SMS", RECEIVE_SMS: "RECEIVE_SMS" },
    RESULTS: { GRANTED: "granted", NEVER_ASK_AGAIN: "never_ask_again" },
    check: jest.fn().mockResolvedValue(true),
    request: jest.fn().mockResolvedValue("granted"),
  },
}));

jest.mock("@/utils/logger", () => ({ log: { info: jest.fn(), warn: jest.fn() } }));

import { PermissionsAndroid } from "react-native";
import {
  getReadSmsPermissionGranted,
  requestReadSmsPermission,
} from "../androidSmsPermissions";

describe("Android SMS permission feature gate", () => {
  const originalFlag = process.env.EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT;

  afterEach(() => {
    if (originalFlag === undefined) delete process.env.EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT;
    else process.env.EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT = originalFlag;
    jest.clearAllMocks();
  });

  it("does not inspect or request inbox permission when the build flag is off", async () => {
    delete process.env.EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT;

    await expect(getReadSmsPermissionGranted()).resolves.toBe(false);
    await expect(requestReadSmsPermission()).resolves.toEqual({
      status: "unavailable",
      readSms: "unavailable",
      receiveSms: "unavailable",
    });
    expect(PermissionsAndroid.check).not.toHaveBeenCalled();
    expect(PermissionsAndroid.request).not.toHaveBeenCalled();
  });

  it("allows a local flagged-on inbox scan to request READ_SMS", async () => {
    process.env.EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT = "true";
    jest.mocked(PermissionsAndroid.check).mockResolvedValue(false);

    await expect(requestReadSmsPermission()).resolves.toMatchObject({
      status: "granted",
      readSms: "granted",
    });
    expect(PermissionsAndroid.request).toHaveBeenCalledWith("READ_SMS");
  });
});
