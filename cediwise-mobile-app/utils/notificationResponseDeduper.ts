type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export type NotificationResponseIdentity = {
  notification: {
    date: number;
    request: { identifier: string };
  };
  actionIdentifier: string;
};

const DEFAULT_MAX_ENTRIES = 100;

export function getNotificationResponseKey(response: NotificationResponseIdentity): string {
  return JSON.stringify([
    response.notification.request.identifier,
    response.notification.date,
    response.actionIdentifier,
  ]);
}

function readKeys(serialized: string | null): string[] {
  if (!serialized) return [];
  try {
    const parsed: unknown = JSON.parse(serialized);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function createNotificationResponseDeduper(options: {
  storage: KeyValueStore;
  storageKey: string;
  clearLastResponse: () => void | Promise<void>;
  maxEntries?: number;
}) {
  const processing = new Set<string>();
  const processed = new Set<string>();
  const maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_MAX_ENTRIES);

  return async function processOnce(
    responseKey: string,
    handleResponse: () => void | Promise<void>,
  ): Promise<boolean> {
    if (!responseKey) return false;

    if (processing.has(responseKey) || processed.has(responseKey)) {
      await options.clearLastResponse();
      return false;
    }

    processing.add(responseKey);
    try {
      const savedKeys = readKeys(await options.storage.getItem(options.storageKey));
      if (savedKeys.includes(responseKey)) {
        processed.add(responseKey);
        await options.clearLastResponse();
        return false;
      }

      // Persist the claim before navigation so a cold-start lookup and the live listener
      // cannot route the same notification twice, including across an app restart.
      const nextKeys = [...savedKeys.filter((key) => key !== responseKey), responseKey].slice(-maxEntries);
      await options.storage.setItem(options.storageKey, JSON.stringify(nextKeys));
      processed.add(responseKey);

      await handleResponse();
      await options.clearLastResponse();
      return true;
    } finally {
      processing.delete(responseKey);
    }
  };
}
