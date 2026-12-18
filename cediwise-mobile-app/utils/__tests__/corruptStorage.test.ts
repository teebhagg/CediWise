const storage = new Map<string, string>();

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => storage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { storage.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { storage.delete(key); }),
    getAllKeys: jest.fn(async () => [...storage.keys()]),
  },
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createOutboxMutation, enqueueOutboxMutation, loadOutboxQueue } from "../offlineOutbox";
import { loadSMEQueue, loadSMEState } from "../smeStorage";
import { acknowledgeQuarantined, countUnseenQuarantined } from "../quarantine";
import { log } from "@/utils/logger";

const copies = () => [...storage].filter(([key]) => key.startsWith("@cediwise_corrupt:a:")).map(([, value]) => value);

describe("unreadable local data", () => {
  beforeEach(() => storage.clear());

  it.each([
    ["shared outbox", "@cediwise_shared_outbox:a", loadOutboxQueue],
    ["SME queue", "@cediwise_sme_queue:a", loadSMEQueue],
    ["SME state", "@cediwise_sme_state:a", loadSMEState],
  ])("copies a damaged %s aside once", async (_name, key, load) => {
    for (const raw of ["{broken", JSON.stringify({ version: 9, userId: "a" })]) {
      storage.clear();
      storage.set(key, raw);
      await load("a");
      await load("a");
      expect(copies()).toEqual([raw]);
    }
  });

  it("keeps the original queue when a later write replaces it", async () => {
    storage.set("@cediwise_shared_outbox:a", "{broken");
    await enqueueOutboxMutation("a", createOutboxMutation({ userId: "a", domain: "budget", kind: "k", payload: {} }));
    expect((await loadOutboxQueue("a")).items).toHaveLength(1);
    expect(copies()).toEqual(["{broken"]);
  });

  it("does not overwrite the original when the copy cannot be saved", async () => {
    storage.set("@cediwise_shared_outbox:a", "{broken");
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error("disk full"));
    const mutation = createOutboxMutation({ userId: "a", domain: "budget", kind: "k", payload: {} });
    await expect(enqueueOutboxMutation("a", mutation)).rejects.toThrow("disk full");
    expect(storage.get("@cediwise_shared_outbox:a")).toBe("{broken");
  });

  it("reports each damaged value once, without its contents", async () => {
    jest.mocked(log.error).mockClear();
    storage.set("@cediwise_sme_queue:a", "{secret-amount");
    await loadSMEQueue("a");
    await loadSMEQueue("a");
    expect(log.error).toHaveBeenCalledTimes(1);
    const sent = jest.mocked(log.error).mock.calls[0].map(String).join(" ");
    expect(sent).toContain("@cediwise_sme_queue invalid_json");
    expect(sent).not.toContain("secret-amount");
  });

  it("hides the notice once acknowledged but keeps the copy", async () => {
    storage.set("@cediwise_sme_queue:a", "{broken");
    await loadSMEQueue("a");
    expect(await countUnseenQuarantined("a")).toBe(1);
    await acknowledgeQuarantined("a");
    expect(await countUnseenQuarantined("a")).toBe(0);
    expect(copies()).toEqual(["{broken"]);
  });
});
