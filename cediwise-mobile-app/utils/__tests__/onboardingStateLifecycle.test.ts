/**
 * A2.3 lifecycle: interrupted saves, reconnect, second device, legacy accounts, account isolation.
 */
const storage = new Map<string, string>();
const mockGetSession = jest.fn();
const mockUpsert = jest.fn();
const mockMaybeSingle = jest.fn();
const mockEq = jest.fn();
const mockSelect = jest.fn();
const mockFrom = jest.fn();
const mockReadTourSeen = jest.fn(async (_userId: string, _tour: string) => false);

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => storage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { storage.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { storage.delete(key); }),
  },
}));
jest.mock("../tourStorage", () => ({ readTourSeen: (userId: string, tour: string) => mockReadTourSeen(userId, tour) }));
jest.mock("../supabase", () => ({
  supabase: {
    auth: { getSession: mockGetSession },
    from: mockFrom,
  },
}));

// eslint-disable-next-line import/first -- Jest mock factories must precede runtime imports.
import {
  getAccountOnboardingRecord,
  upsertAccountOnboardingRecord,
  type AccountOnboardingRecord,
} from "../onboardingState";

const USER_A = "onboarding-user-a";
const USER_B = "onboarding-user-b";

function record(userId: string, over: Partial<AccountOnboardingRecord> = {}): AccountOnboardingRecord {
  return {
    userId,
    onboardingVersion: 1,
    state1Status: "never_seen",
    state1SeenAt: null,
    state1CompletedAt: null,
    state1DismissedAt: null,
    state1InvalidatedAt: null,
    state2Status: "never_seen",
    state2SeenAt: null,
    state2CompletedAt: null,
    state2DismissedAt: null,
    ...over,
  };
}

describe("onboarding state lifecycle (A2.3)", () => {
  beforeEach(() => {
    storage.clear();
    jest.clearAllMocks();
    mockReadTourSeen.mockResolvedValue(false);
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: USER_A } } }, error: null });
    mockUpsert.mockResolvedValue({ error: null });
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockEq.mockReturnValue({ maybeSingle: mockMaybeSingle });
    mockSelect.mockReturnValue({ eq: mockEq });
    mockFrom.mockReturnValue({ upsert: mockUpsert, select: mockSelect });
  });

  it("interrupted save: a failed remote upsert keeps the local state", async () => {
    mockUpsert.mockResolvedValueOnce({ error: new Error("network down") });
    const next = record(USER_A, { state1Status: "completed", state1CompletedAt: "2026-12-09T10:00:00.000Z" });

    await upsertAccountOnboardingRecord(next);

    const local = await getAccountOnboardingRecord(USER_A);
    expect(local.state1Status).toBe("completed");
    expect(mockUpsert).toHaveBeenCalledTimes(1);
  });

  it("reconnect: a later save after a failure syncs the full record", async () => {
    mockUpsert.mockResolvedValueOnce({ error: new Error("offline") });
    await upsertAccountOnboardingRecord(record(USER_A, { state1Status: "dismissed", state1DismissedAt: "2026-12-09T10:00:00.000Z" }));

    mockUpsert.mockResolvedValueOnce({ error: null });
    await upsertAccountOnboardingRecord(record(USER_A, { state1Status: "dismissed", state1DismissedAt: "2026-12-09T10:00:00.000Z", state2Status: "in_progress" }));

    expect(mockUpsert).toHaveBeenCalledTimes(2);
    const payload = mockUpsert.mock.calls[1][0];
    expect(payload.user_id).toBe(USER_A);
    expect(payload.state_1_status).toBe("dismissed");
    expect(payload.state_2_status).toBe("in_progress");
  });

  it("second device: with no local cache, the remote record is adopted and cached", async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        user_id: USER_A,
        onboarding_version: 1,
        state_1_status: "completed",
        state_1_seen_at: "2026-12-08T09:00:00.000Z",
        state_1_completed_at: "2026-12-08T09:05:00.000Z",
        state_1_dismissed_at: null,
        state_1_invalidated_at: null,
        state_2_status: "in_progress",
        state_2_seen_at: null,
        state_2_completed_at: null,
        state_2_dismissed_at: null,
        vitals_skipped: false,
      },
      error: null,
    });

    const adopted = await getAccountOnboardingRecord(USER_A);

    expect(adopted.state1Status).toBe("completed");
    expect(adopted.state2Status).toBe("in_progress");
    const cached = await getAccountOnboardingRecord(USER_A);
    expect(cached.state1Status).toBe("completed");
    expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
  });

  it("remote read failure falls back to a never-seen record instead of throwing", async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: new Error("timeout") });

    const fallback = await getAccountOnboardingRecord(USER_A);

    expect(fallback.state1Status).toBe("never_seen");
    expect(fallback.state2Status).toBe("never_seen");
  });

  it("existing account without a record: legacy tour-seen flags map to completed states", async () => {
    mockReadTourSeen.mockImplementation(async (_userId: string, tour: string) => tour === "home");

    const legacy = await getAccountOnboardingRecord(USER_A);

    expect(legacy.state1Status).toBe("completed");
    expect(legacy.state1SeenAt).not.toBeNull();
    expect(legacy.state2Status).toBe("never_seen");
  });

  it("account isolation: another account's save is not written remotely", async () => {
    await upsertAccountOnboardingRecord(record(USER_B, { state1Status: "completed" }));

    expect(mockUpsert).not.toHaveBeenCalled();
    const b = await getAccountOnboardingRecord(USER_B);
    expect(b.state1Status).toBe("completed");
    const a = await getAccountOnboardingRecord(USER_A);
    expect(a.state1Status).toBe("never_seen");
  });
});
