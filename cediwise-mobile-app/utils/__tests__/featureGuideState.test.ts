/** @jest-environment node */

import {
  markFeatureGuidesSeen,
  readWhatsNewCardMeta,
  syncFeatureGuideStates,
  writeWhatsNewCardMeta,
} from "../featureGuideState";

const mockStorage = new Map<string, string>();
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => {
    mockStorage.set(key, value);
  }),
}));
jest.mock("@/utils/logger", () => ({ log: { warn: jest.fn() } }));

let mockRows: Record<string, unknown>[] = [];
const mockUpsert = jest.fn();
jest.mock("@/utils/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "u" } } } }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({ in: async () => ({ data: mockRows, error: null }) }),
      }),
      upsert: (row: Record<string, unknown>) => {
        mockUpsert(row);
        const updated_at = "2026-11-27T00:00:00.000Z";
        mockRows = [{ ...row, updated_at }];
        return {
          select: () => ({
            single: async () => ({ data: { updated_at }, error: null }),
          }),
        };
      },
    }),
  },
}));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("feature guide state storage", () => {
  beforeEach(() => {
    mockStorage.clear();
    mockRows = [];
    mockUpsert.mockClear();
  });

  it("saves a new account's entries as seen, readable straight away", async () => {
    await markFeatureGuidesSeen("u", [{ key: "a", revision: 1 }]);
    const states = await syncFeatureGuideStates("u", ["a"]);
    expect(states.a?.status).toBe("completed");
  });

  it("uploads once even when the device clock is ahead of the server", async () => {
    const { setFeatureGuideState } = jest.requireActual("../featureGuideState");
    await setFeatureGuideState("u", "a", 1, "dismissed", "2099-01-01T00:00:00.000Z");
    await flush();
    await syncFeatureGuideStates("u", ["a"]);
    await syncFeatureGuideStates("u", ["a"]);
    await flush();
    expect(mockUpsert).toHaveBeenCalledTimes(1);
  });

  it("takes the account's choice made on another device", async () => {
    mockRows = [
      { guide_key: "a", revision: 1, status: "dismissed", updated_at: "2026-11-01T00:00:00.000Z" },
    ];
    const states = await syncFeatureGuideStates("u", ["a"]);
    expect(states.a?.status).toBe("dismissed");
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("keeps a snooze when the initial shown marker is written at the same time", async () => {
    const shown = {
      revision: 1,
      shownAt: "2026-12-02T00:00:00.000Z",
      snoozeCount: 0,
      snoozedUntil: null,
    };
    const snoozed = {
      ...shown,
      snoozeCount: 1,
      snoozedUntil: "2026-12-05T00:00:00.000Z",
    };

    await Promise.all([
      writeWhatsNewCardMeta("u", "momo-import", shown),
      writeWhatsNewCardMeta("u", "momo-import", snoozed),
      writeWhatsNewCardMeta("u", "batch-expense-entry", shown),
    ]);

    await expect(readWhatsNewCardMeta("u")).resolves.toEqual({
      "momo-import": snoozed,
      "batch-expense-entry": shown,
    });
  });
});
