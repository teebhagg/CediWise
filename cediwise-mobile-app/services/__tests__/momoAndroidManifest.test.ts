import { readFileSync } from "node:fs";
import { join } from "node:path";

const { configureManifestForMoMoCapture } = require("../../plugins/withCediWiseMoMoSms");

const READ_SMS = "android.permission.READ_SMS";
const RECEIVE_SMS = "android.permission.RECEIVE_SMS";

function manifestFixture() {
  return {
    manifest: {
      $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
      "uses-permission": [
        { $: { "android:name": READ_SMS } },
        { $: { "android:name": "android.permission.INTERNET" } },
      ],
      "uses-permission-sdk-23": [{ $: { "android:name": RECEIVE_SMS } }],
      application: [{
        $: { "android:name": ".MainApplication" },
        receiver: [
          { $: { "android:name": ".sms.MoMoSmsReceiver", "android:enabled": "true" } },
          { $: { "android:name": ".OtherReceiver" } },
        ],
      }],
    },
  };
}

describe("MoMo Android manifest release gate", () => {
  it("removes inbox permissions and the SMS receiver when live import is off", () => {
    const result = configureManifestForMoMoCapture(manifestFixture(), false);
    const manifest = result.manifest;
    const permissions = [
      ...(manifest["uses-permission"] ?? []),
      ...(manifest["uses-permission-sdk-23"] ?? []),
      ...(manifest["uses-permission-sdk-m"] ?? []),
    ];

    expect(permissions.filter((entry: any) => [READ_SMS, RECEIVE_SMS].includes(entry.$["android:name"])))
      .toEqual([
        { $: { "android:name": READ_SMS, "tools:node": "remove" } },
        { $: { "android:name": RECEIVE_SMS, "tools:node": "remove" } },
      ]);
    expect(manifest.$["xmlns:tools"]).toBe("http://schemas.android.com/tools");
    expect(manifest.application[0].receiver).toEqual([{ $: { "android:name": ".OtherReceiver" } }]);
  });

  it("adds inbox permissions and the SMS receiver only when live import is on", () => {
    const result = configureManifestForMoMoCapture(manifestFixture(), true);
    const permissions = result.manifest["uses-permission"];

    expect(permissions.filter((entry: any) => [READ_SMS, RECEIVE_SMS].includes(entry.$["android:name"])))
      .toEqual([
        { $: { "android:name": READ_SMS } },
        { $: { "android:name": RECEIVE_SMS } },
      ]);
    expect(result.manifest.application[0].receiver).toHaveLength(2);
    expect(result.manifest.application[0].receiver[1].$).toMatchObject({
      "android:name": ".sms.MoMoSmsReceiver",
      "android:enabled": "true",
    });
    expect(JSON.stringify(result.manifest)).not.toContain("tools:node");
  });

  it("keeps SMS permissions out of static Expo permissions so the plugin owns the gate", () => {
    const appConfig = JSON.parse(readFileSync(join(__dirname, "../../app.json"), "utf8"));
    const permissions: string[] = appConfig.expo.android.permissions;
    expect(permissions).not.toContain(READ_SMS);
    expect(permissions).not.toContain(RECEIVE_SMS);
  });
});
