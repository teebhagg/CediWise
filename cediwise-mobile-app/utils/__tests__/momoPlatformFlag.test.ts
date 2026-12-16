const load = (os: "ios" | "android") => {
  jest.resetModules();
  jest.doMock("react-native", () => ({ Platform: { OS: os } }));
  return require("@/constants/smsImport").isMoMoSmsLiveImportEnvEnabled as () => boolean;
};

it("switches iPhone and Android automatic import separately", () => {
  process.env.EXPO_PUBLIC_MOMO_IOS_AUTO_IMPORT = "true";
  process.env.EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT = "false";
  expect(load("ios")()).toBe(true);
  expect(load("android")()).toBe(false);
});
