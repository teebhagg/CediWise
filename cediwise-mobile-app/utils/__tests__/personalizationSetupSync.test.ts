const storage = new Map<string, string>();
const mockEnqueueMutation = jest.fn();
const mockLoadBudgetQueue = jest.fn();
const mockFlushUntilCleared = jest.fn();
const mockIsOnline = jest.fn();
const mockFetchRemote = jest.fn();
const mockWriteStatusCache = jest.fn();
const mockClearDraft = jest.fn();

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => storage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { storage.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { storage.delete(key); }),
  },
}));
jest.mock("@/utils/profileVitals", () => ({
  clearVitalsDraftCache: mockClearDraft,
  fetchPersonalizationStatusRemote: mockFetchRemote,
  writePersonalizationStatusCache: mockWriteStatusCache,
}));
jest.mock("@/utils/budgetStorage", () => ({
  enqueueMutation: mockEnqueueMutation,
  loadBudgetQueue: mockLoadBudgetQueue,
}));
jest.mock("@/utils/budgetSync", () => ({
  flushBudgetQueueUntilMutationIdsCleared: mockFlushUntilCleared,
}));
jest.mock("@/utils/connectivity", () => ({ isOnline: mockIsOnline }));

// eslint-disable-next-line import/first -- Jest mock factories must precede runtime imports.
import {
  readPendingPersonalizationSetup,
  retryPendingPersonalizationSetup,
  writePendingPersonalizationSetup,
  type PendingPersonalizationSetup,
} from "../personalizationSetupSync";

const USER = "user-setup-test";
const marker: PendingPersonalizationSetup = {
  version: 1,
  userId: USER,
  requiredMutationIds: ["profile-vitals", "budget-cycle"],
  completionMutationId: `vitals-setup-complete:${USER}`,
  createdAt: "2026-12-01T00:00:00.000Z",
  profileReady: true,
};

describe("pending personalization setup sync", () => {
  beforeEach(() => {
    storage.clear();
    jest.clearAllMocks();
    mockIsOnline.mockResolvedValue(true);
    mockLoadBudgetQueue.mockResolvedValue({ items: [] });
    mockFlushUntilCleared.mockResolvedValue({ ok: true });
    mockFetchRemote.mockResolvedValue({ exists: true, setupCompleted: false });
    mockWriteStatusCache.mockResolvedValue(undefined);
    mockClearDraft.mockResolvedValue(undefined);
  });

  it("persists and reloads a restart-safe, account-scoped checkpoint", async () => {
    await writePendingPersonalizationSetup(marker);
    expect(await readPendingPersonalizationSetup(USER)).toEqual(marker);
    expect(await readPendingPersonalizationSetup("other-account")).toBeNull();
  });

  it("keeps the checkpoint and does not mark setup complete while offline", async () => {
    await writePendingPersonalizationSetup(marker);
    mockIsOnline.mockResolvedValue(false);

    const result = await retryPendingPersonalizationSetup(USER);

    expect(result.ok).toBe(false);
    expect(await readPendingPersonalizationSetup(USER)).toEqual(marker);
    expect(mockEnqueueMutation).not.toHaveBeenCalled();
    expect(mockFetchRemote).not.toHaveBeenCalled();
  });

  it("does not queue server completion until all required writes sync", async () => {
    await writePendingPersonalizationSetup(marker);
    mockFlushUntilCleared.mockResolvedValue({ ok: false, error: "Budget sync failed" });

    const result = await retryPendingPersonalizationSetup(USER);

    expect(result).toEqual({ ok: false, error: "Budget sync failed" });
    expect(mockFlushUntilCleared).toHaveBeenCalledWith(USER, ["profile-vitals", "budget-cycle"]);
    expect(mockFetchRemote).not.toHaveBeenCalled();
    expect(mockEnqueueMutation).not.toHaveBeenCalled();
    expect(await readPendingPersonalizationSetup(USER)).toEqual(marker);
  });

  it("queues completion only after required writes and clears after remote confirmation", async () => {
    await writePendingPersonalizationSetup(marker);
    mockLoadBudgetQueue.mockResolvedValue({ items: [{ id: "untracked-queued-budget-write" }] });
    mockFetchRemote
      .mockResolvedValueOnce({ exists: true, setupCompleted: false })
      .mockResolvedValueOnce({ exists: true, setupCompleted: true });

    const result = await retryPendingPersonalizationSetup(USER);

    expect(result).toEqual({ ok: true });
    expect(mockFlushUntilCleared).toHaveBeenNthCalledWith(1, USER, [
      "profile-vitals",
      "budget-cycle",
      "untracked-queued-budget-write",
    ]);
    expect(mockEnqueueMutation).toHaveBeenCalledWith(USER, expect.objectContaining({
      id: marker.completionMutationId,
      userId: USER,
      kind: "upsert_profile",
      payload: { id: USER, setup_completed: true },
    }));
    expect(mockFlushUntilCleared).toHaveBeenNthCalledWith(2, USER, [marker.completionMutationId]);
    expect(await readPendingPersonalizationSetup(USER)).toBeNull();
    expect(mockClearDraft).toHaveBeenCalledWith(USER);
    expect(mockWriteStatusCache).toHaveBeenCalledWith(USER, true, {
      serverSetupCompleted: true,
      skippedVitals: false,
    });
  });

  it("refuses to complete a checkpoint before the profile payload is ready", async () => {
    await writePendingPersonalizationSetup({ ...marker, profileReady: false });

    const result = await retryPendingPersonalizationSetup(USER);

    expect(result.ok).toBe(false);
    expect(mockIsOnline).not.toHaveBeenCalled();
    expect(mockEnqueueMutation).not.toHaveBeenCalled();
    expect(await readPendingPersonalizationSetup(USER)).toEqual({ ...marker, profileReady: false });
  });
});
