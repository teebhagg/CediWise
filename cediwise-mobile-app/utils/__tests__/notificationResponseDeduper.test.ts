import {
  createNotificationResponseDeduper,
  getNotificationResponseKey,
  type NotificationResponseIdentity,
} from "@/utils/notificationResponseDeduper";

function response(identifier: string, date = 1): NotificationResponseIdentity {
  return {
    notification: { date, request: { identifier } },
    actionIdentifier: "expo.modules.notifications.actions.DEFAULT",
  };
}

function createStorage() {
  const values = new Map<string, string>();
  return {
    getItem: jest.fn(async (key: string) => values.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
    values,
  };
}

describe("notificationResponseDeduper", () => {
  it("routes the same response once and clears repeated selections", async () => {
    const storage = createStorage();
    const clearLastResponse = jest.fn();
    const processOnce = createNotificationResponseDeduper({
      storage,
      storageKey: "handled",
      clearLastResponse,
    });
    const route = jest.fn();
    const key = getNotificationResponseKey(response("request-1"));

    await expect(processOnce(key, route)).resolves.toBe(true);
    await expect(processOnce(key, route)).resolves.toBe(false);

    expect(route).toHaveBeenCalledTimes(1);
    expect(clearLastResponse).toHaveBeenCalledTimes(2);
  });

  it("deduplicates responses across processor recreation", async () => {
    const storage = createStorage();
    const clearLastResponse = jest.fn();
    const key = getNotificationResponseKey(response("cold-start"));
    const firstProcessor = createNotificationResponseDeduper({
      storage,
      storageKey: "handled",
      clearLastResponse,
    });
    const secondProcessor = createNotificationResponseDeduper({
      storage,
      storageKey: "handled",
      clearLastResponse,
    });
    const route = jest.fn();

    await firstProcessor(key, route);
    await expect(secondProcessor(key, route)).resolves.toBe(false);

    expect(route).toHaveBeenCalledTimes(1);
  });

  it("does not process a listener and cold-start copy concurrently", async () => {
    const storage = createStorage();
    const clearLastResponse = jest.fn();
    const processOnce = createNotificationResponseDeduper({
      storage,
      storageKey: "handled",
      clearLastResponse,
    });
    const route = jest.fn();
    const key = getNotificationResponseKey(response("concurrent"));
    let unblockHandler!: () => void;
    let handlerStarted!: () => void;
    const handlerGate = new Promise<void>((resolve) => {
      unblockHandler = resolve;
    });
    const started = new Promise<void>((resolve) => {
      handlerStarted = resolve;
    });

    const liveListener = processOnce(key, async () => {
      handlerStarted();
      await handlerGate;
      route();
    });
    await started;
    await expect(processOnce(key, route)).resolves.toBe(false);
    unblockHandler();
    await expect(liveListener).resolves.toBe(true);

    expect(route).toHaveBeenCalledTimes(1);
    expect(clearLastResponse).toHaveBeenCalledTimes(2);
  });

  it("processes distinct notification occurrences even when they may share a route", async () => {
    const storage = createStorage();
    const processOnce = createNotificationResponseDeduper({
      storage,
      storageKey: "handled",
      clearLastResponse: jest.fn(),
    });
    const route = jest.fn();

    await processOnce(getNotificationResponseKey(response("daily-reminder", 1)), route);
    await processOnce(getNotificationResponseKey(response("daily-reminder", 2)), route);

    expect(route).toHaveBeenCalledTimes(2);
  });

  it("does not mark a response handled when persistence fails", async () => {
    const storage = createStorage();
    storage.setItem.mockRejectedValueOnce(new Error("storage unavailable"));
    const processOnce = createNotificationResponseDeduper({
      storage,
      storageKey: "handled",
      clearLastResponse: jest.fn(),
    });
    const route = jest.fn();
    const key = getNotificationResponseKey(response("retry"));

    await expect(processOnce(key, route)).rejects.toThrow("storage unavailable");
    await expect(processOnce(key, route)).resolves.toBe(true);

    expect(route).toHaveBeenCalledTimes(1);
  });
});
