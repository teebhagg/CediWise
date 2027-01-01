import { summarizeAppVersions } from "./app-version-usage";

const NOW = Date.parse("2027-01-01T00:00:00Z");
const device = (platform: string, app_version: string | null, last_seen_at: string | null = "2026-12-20T00:00:00Z") =>
  ({ platform, app_version, last_seen_at });

describe("summarizeAppVersions", () => {
  it("counts devices per version, newest first, against each platform's own latest version", () => {
    const usage = summarizeAppVersions([
      device("ios", "0.3.2"), device("android", "0.3.2", "2026-07-01T00:00:00Z"),
      device("ios", "0.4.1"), device("android", "0.4.0"), device("android", "0.10.0"),
    ], { ios: "0.4.1", android: "0.4.0" }, NOW);
    expect(usage.rows.map((row) => [row.version, row.ios, row.android, row.seenRecently, row.outdated])).toEqual([
      ["0.10.0", 0, 1, 1, 0], ["0.4.1", 1, 0, 1, 0], ["0.4.0", 0, 1, 1, 0], ["0.3.2", 1, 1, 1, 2],
    ]);
    expect(usage).toMatchObject({ total: 5, outdated: 2, outdatedSeenRecently: 1 });
  });

  it("does not call a device outdated when its version or the latest version is unknown", () => {
    const usage = summarizeAppVersions([device("ios", "unknown"), device("ios", null), device("android", "0.1.0")], { ios: "0.4.1" }, NOW);
    expect(usage.outdated).toBe(0);
    expect(usage.rows.map((row) => row.version)).toEqual(["0.1.0", "Unknown"]);
  });
});
