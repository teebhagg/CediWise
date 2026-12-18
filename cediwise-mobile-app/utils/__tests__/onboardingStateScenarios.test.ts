/**
 * A2.4 scenarios: first login, partial completion, app kill during save, offline login,
 * logout suspension and account switch. Uses the same mocks as onboardingStateLifecycle.test.ts.
 */
const storage = new Map<string, string>();
const mockGetSession = jest.fn();
const mockUpsert = jest.fn();
const mockMaybeSingle = jest.fn();
const mockEq = jest.fn();
const mockSelect = jest.fn();
const mockFrom = jest.fn();

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => storage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { storage.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { storage.delete(key); }),
  },
}));
jest.mock("../tourStorage", () => ({ readTourSeen: jest.fn(async () => false) }));
jest.mock("../supabase", () => ({
  supabase: { auth: { getSession: mockGetSession }, from: mockFrom },
}));

// eslint-disable-next-line import/first -- Jest mock factories must precede runtime imports.
import {
  getAccountOnboardingRecord,
  resumeOnboardingRemotePersist,
  suspendOnboardingRemotePersist,
  upsertAccountOnboardingRecord,
  type AccountOnboardingRecord,
} from "../onboardingState";

const USER_A = "scenario-user-a";
const USER_B = "scenario-user-b";

function rec(userId: string, over: Partial<AccountOnboardingRecord> = {}): AccountOnboardingRecord {
  return {
    userId, onboardingVersion: 1,
    state1Status: "never_seen", state1SeenAt: null, state1CompletedAt: null, state1DismissedAt: null, state1InvalidatedAt: null,
    state2Status: "never_seen", state2SeenAt: null, state2CompletedAt: null, state2DismissedAt: null,
    ...over,
  };
}

describe("onboarding scenarios (A2.4)", () => {
  beforeEach(() => {
    storage.clear();
    jest.clearAllMocks();
    resumeOnboardingRemotePersist();
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: USER_A } } }, error: null });
    mockUpsert.mockResolvedValue({ error: null });
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockEq.mockReturnValue({ maybeSingle: mockMaybeSingle });
    mockSelect.mockReturnValue({ eq: mockEq });
    mockFrom.mockReturnValue({ upsert: mockUpsert, select: mockSelect });
  });

  it("first login: a new account starts never_seen and is persisted when first changed", async () => {
    const first = await getAccountOnboardingRecord(USER_A);
    expect(first.state1Status).toBe("never_seen");

    await upsertAccountOnboardingRecord(rec(USER_A, { state1Status: "in_progress" }));
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(mockUpsert.mock.calls[0][0].state_1_status).toBe("in_progress");
  });

  it("partial completion: step progress survives a restart from local storage", async () => {
    mockUpsert.mockResolvedValueOnce({ error: new Error("offline") });
    await upsertAccountOnboardingRecord(rec(USER_A, { state1Status: "completed", state2Status: "in_progress" }));

    // Simulated restart: the local cache alone is read, without any remote call.
    mockMaybeSingle.mockClear();
    const restarted = await getAccountOnboardingRecord(USER_A);
    expect(restarted.state1Status).toBe("completed");
    expect(restarted.state2Status).toBe("in_progress");
    expect(mockMaybeSingle).not.toHaveBeenCalled();
  });

  it("app killed during save: the local write happens even when the remote call never returns", async () => {
    mockUpsert.mockReturnValueOnce(new Promise(() => {})); // never resolves, as if the app died mid-save
    void upsertAccountOnboardingRecord(rec(USER_A, { state2Status: "completed" }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const restored = await getAccountOnboardingRecord(USER_A);
    expect(restored.state2Status).toBe("completed");
  });

  it("offline login: when remote is unreachable, the saved local state is used", async () => {
    await upsertAccountOnboardingRecord(rec(USER_A, { state1Status: "dismissed", state1DismissedAt: "2026-12-09T10:00:00.000Z" }));
    mockMaybeSingle.mockRejectedValueOnce(new Error("offline"));

    const offline = await getAccountOnboardingRecord(USER_A);
    expect(offline.state1Status).toBe("dismissed");
  });

  it("logout: remote persistence is suspended, so a logging-out save is not sent", async () => {
    suspendOnboardingRemotePersist();
    try {
      await upsertAccountOnboardingRecord(rec(USER_A, { state1Status: "completed" }));
      expect(mockUpsert).not.toHaveBeenCalled();
    } finally {
      resumeOnboardingRemotePersist();
    }
  });

  it("account switch: user B's progress never reaches user A's record", async () => {
    await upsertAccountOnboardingRecord(rec(USER_A, { state1Status: "completed" }));
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: USER_B } } }, error: null });
    await upsertAccountOnboardingRecord(rec(USER_B, { state1Status: "in_progress" }));

    const a = await getAccountOnboardingRecord(USER_A);
    const b = await getAccountOnboardingRecord(USER_B);
    expect(a.state1Status).toBe("completed");
    expect(b.state1Status).toBe("in_progress");
    // The save made before the switch went out for A; nothing after the switch may use A.
    const afterSwitch = mockUpsert.mock.calls.slice(1);
    expect(afterSwitch.length).toBe(1);
    expect(afterSwitch.every((call) => call[0].user_id === USER_B)).toBe(true);
  });
});
