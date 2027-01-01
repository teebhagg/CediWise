import { compareVersions } from "@/lib/utils/user-filters";

export type AppVersionDevice = {
  platform: string | null;
  app_version: string | null;
  last_seen_at: string | null;
};

export type AppVersionUsage = {
  rows: Array<{ version: string; ios: number; android: number; seenRecently: number; outdated: number }>;
  total: number;
  outdated: number;
  outdatedSeenRecently: number;
};

export const RECENT_DAYS = 30;
const VERSION = /^\d{1,6}(\.\d{1,6}){0,3}$/;

/** Counts active devices per app version, newest first. Unreadable versions are never called outdated. */
export function summarizeAppVersions(
  devices: AppVersionDevice[],
  latest: Partial<Record<string, string>>,
  now = Date.now(),
): AppVersionUsage {
  const rows = new Map<string, AppVersionUsage["rows"][number]>();
  const recentAfter = now - RECENT_DAYS * 24 * 60 * 60 * 1000;
  let outdatedSeenRecently = 0;
  for (const device of devices) {
    const known = device.app_version && VERSION.test(device.app_version) ? device.app_version : null;
    const version = known ?? "Unknown";
    const row = rows.get(version) ?? { version, ios: 0, android: 0, seenRecently: 0, outdated: 0 };
    if (device.platform === "ios") row.ios += 1;
    else if (device.platform === "android") row.android += 1;
    const seen = device.last_seen_at !== null && Date.parse(device.last_seen_at) >= recentAfter;
    if (seen) row.seenRecently += 1;
    const current = latest[device.platform ?? ""];
    if (known && current && compareVersions(known, current) < 0) {
      row.outdated += 1;
      if (seen) outdatedSeenRecently += 1;
    }
    rows.set(version, row);
  }
  const sorted = [...rows.values()].sort((a, b) =>
    a.version === "Unknown" ? 1 : b.version === "Unknown" ? -1 : compareVersions(b.version, a.version));
  return {
    rows: sorted,
    total: devices.length,
    outdated: sorted.reduce((sum, row) => sum + row.outdated, 0),
    outdatedSeenRecently,
  };
}
