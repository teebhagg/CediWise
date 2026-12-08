import { getVaultSyncStatus } from "../vaultSyncStatus";

const idle = {
  isLoading: false,
  isRefreshing: false,
  lastError: null,
  lastSyncedAt: null,
};

describe("getVaultSyncStatus", () => {
  it("shows syncing while an initial load or refresh is in progress", () => {
    expect(getVaultSyncStatus({ ...idle, isLoading: true, lastError: "offline" })).toBe(
      "Syncing savings entries…",
    );
    expect(getVaultSyncStatus({ ...idle, isRefreshing: true })).toBe("Syncing savings entries…");
  });

  it("explains that saved data remains visible after a sync failure", () => {
    expect(getVaultSyncStatus({ ...idle, lastError: "offline" })).toBe(
      "Couldn’t sync. Showing saved data; pull to retry.",
    );
  });

  it("shows the last successful sync time", () => {
    expect(getVaultSyncStatus({ ...idle, lastSyncedAt: "2026-11-28T12:00:00.000Z" })).toMatch(
      /^Last synced /,
    );
  });

  it("prompts a user to refresh before the first successful sync", () => {
    expect(getVaultSyncStatus(idle)).toBe("Not synced yet. Pull to refresh.");
  });
});
