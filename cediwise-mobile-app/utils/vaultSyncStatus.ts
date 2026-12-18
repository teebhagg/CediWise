type VaultSyncStatusInput = {
  isLoading: boolean;
  isRefreshing: boolean;
  lastError: string | null;
  lastSyncedAt: string | null;
};

export function getVaultSyncStatus({
  isLoading,
  isRefreshing,
  lastError,
  lastSyncedAt,
}: VaultSyncStatusInput): string {
  if (isLoading || isRefreshing) return "Syncing savings entries…";
  if (lastError) return "Couldn’t sync. Showing saved data; pull to retry.";
  if (lastSyncedAt) return `Last synced ${new Date(lastSyncedAt).toLocaleString()}`;
  return "Not synced yet. Pull to refresh.";
}
