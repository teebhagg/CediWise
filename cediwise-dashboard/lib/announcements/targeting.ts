/** Oldest app version that can show targeted push, or null while the feature is off. */
export function targetedPushMinimumVersion(): string | null {
  const version = process.env.TARGETED_ADMIN_PUSH_MIN_APP_VERSION?.trim() ?? "";
  return process.env.ENABLE_TARGETED_ADMIN_PUSH === "true" && /^\d+(?:\.\d+){1,3}$/.test(version) ? version : null;
}
