export const OFFLINE_PULL_REFRESH_TITLE = "You're offline";
export const OFFLINE_PULL_REFRESH_DESCRIPTION =
  "Sync can only work when internet connectivity is available. Reconnect and pull to refresh again.";

/**
 * Runs a pull-to-refresh. When the device is known to be offline, the refresh
 * is not started: the user gets a message and the spinner is stopped. Unknown
 * connectivity (null) still refreshes, so startup does not block sync.
 */
export function runPullRefresh(
  isConnected: boolean | null,
  onRefresh: (() => unknown) | undefined,
  deps: {
    notifyOffline: (title: string, description: string) => void;
    stopSpinner: () => void;
  },
): void {
  if (isConnected === false) {
    deps.notifyOffline(OFFLINE_PULL_REFRESH_TITLE, OFFLINE_PULL_REFRESH_DESCRIPTION);
    deps.stopSpinner();
    return;
  }
  onRefresh?.();
}
