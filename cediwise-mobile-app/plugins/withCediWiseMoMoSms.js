const fs = require("node:fs");
const path = require("node:path");
const {
  AndroidConfig,
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require("@expo/config-plugins");

const PACKAGE_LINE = "add(com.cediwise.app.sms.MoMoSmsPackage())";
const SMS_PERMISSIONS = [
  "android.permission.READ_SMS",
  "android.permission.RECEIVE_SMS",
];

function configureManifestForMoMoCapture(androidManifest, enabled) {
  const manifest = androidManifest.manifest || androidManifest;
  const permissionKeys = [
    "uses-permission",
    "uses-permission-sdk-23",
    "uses-permission-sdk-m",
  ];
  const names = new Set(SMS_PERMISSIONS);

  for (const key of permissionKeys) {
    manifest[key] = (Array.isArray(manifest[key]) ? manifest[key] : []).filter(
      (permission) => !names.has(permission.$?.["android:name"]),
    );
  }

  if (enabled) {
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    for (const name of SMS_PERMISSIONS) {
      manifest["uses-permission"].push({ $: { "android:name": name } });
    }
  } else {
    manifest.$ = manifest.$ || {};
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    for (const name of SMS_PERMISSIONS) {
      manifest["uses-permission"].push({
        $: { "android:name": name, "tools:node": "remove" },
      });
    }
  }

  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  const receivers = Array.isArray(application.receiver) ? application.receiver : [];
  application.receiver = receivers.filter(
    (receiver) => receiver.$?.["android:name"] !== ".sms.MoMoSmsReceiver",
  );
  if (enabled) {
    application.receiver.push({
      $: {
        "android:name": ".sms.MoMoSmsReceiver",
        "android:enabled": "true",
        "android:exported": "true",
        "android:permission": "android.permission.BROADCAST_SMS",
      },
      "intent-filter": [{
        $: { "android:priority": "100" },
        action: [{ $: { "android:name": "android.provider.Telephony.SMS_RECEIVED" } }],
      }],
    });
  }
  return androidManifest;
}

module.exports = function withCediWiseMoMoSms(config) {
  const liveImportFlag = process.env.EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT;
  const liveImportEnabled = liveImportFlag === "1" || liveImportFlag === "true";

  config = withAndroidManifest(config, (mod) => {
    configureManifestForMoMoCapture(mod.modResults, liveImportEnabled);
    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes("androidx.work:work-runtime-ktx")) {
      mod.modResults.contents = mod.modResults.contents.replace(
        'implementation("com.facebook.react:react-android")',
        'implementation("com.facebook.react:react-android")\n    implementation("androidx.work:work-runtime-ktx:2.10.1")\n    implementation("androidx.security:security-crypto:1.1.0-alpha06")',
      );
    }
    return mod;
  });

  config = withMainApplication(config, (mod) => {
    if (!mod.modResults.contents.includes(PACKAGE_LINE)) {
      mod.modResults.contents = mod.modResults.contents.replace(
        "PackageList(this).packages.apply {",
        `PackageList(this).packages.apply {\n              ${PACKAGE_LINE}`,
      );
    }
    return mod;
  });

  return withDangerousMod(config, ["android", async (mod) => {
    const source = path.join(mod.modRequest.projectRoot, "native", "momo-sms", "sms");
    const target = path.join(mod.modRequest.platformProjectRoot, "app", "src", "main", "java", "com", "cediwise", "app", "sms");
    fs.mkdirSync(target, { recursive: true });
    fs.cpSync(source, target, { recursive: true });
    return mod;
  }]);
};

module.exports.configureManifestForMoMoCapture = configureManifestForMoMoCapture;
