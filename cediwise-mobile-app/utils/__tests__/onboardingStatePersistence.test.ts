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
  supabase: {
    auth: { getSession: mockGetSession },
    from: mockFrom,
  },
}));

// eslint-disable-next-line import/first -- Jest mock factories must precede runtime imports.
import {
  getAccountOnboardingRecord,
  setAccountVitalsSkipped,
} from "../onboardingState";

const USER_A = "onboarding-user-a";
const USER_B = "onboarding-user-b";

describe("account-scoped vitals skip persistence", () => {
  beforeEach(() => {
    storage.clear();
    jest.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: USER_A } } }, error: null });
    mockUpsert.mockResolvedValue({ error: null });
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockEq.mockReturnValue({ maybeSingle: mockMaybeSingle });
    mockSelect.mockReturnValue({ eq: mockEq });
    mockFrom.mockReturnValue({
      upsert: mockUpsert,
      select: mockSelect,
    });
  });

  it("saves the choice locally and syncs only the account skip column", async () => {
    const saved = await setAccountVitalsSkipped(USER_A, true);
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(saved.vitalsSkipped).toBe(true);
    expect(mockUpsert).toHaveBeenCalledWith(
      { user_id: USER_A, vitals_skipped: true },
      { onConflict: "user_id" },
    );
    expect(await getAccountOnboardingRecord(USER_A)).toMatchObject({
      userId: USER_A,
      vitalsSkipped: true,
      vitalsSkippedSyncPending: false,
    });
    expect(await getAccountOnboardingRecord(USER_B)).toMatchObject({
      userId: USER_B,
      vitalsSkipped: false,
    });
  });

  it("keeps the local choice pending and never writes when the active account changed", async () => {
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: USER_B } } }, error: null });

    await setAccountVitalsSkipped(USER_A, true);
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(mockUpsert).not.toHaveBeenCalled();
    expect(await getAccountOnboardingRecord(USER_A)).toMatchObject({
      userId: USER_A,
      vitalsSkipped: true,
      vitalsSkippedSyncPending: true,
    });
    expect(await getAccountOnboardingRecord(USER_B)).toMatchObject({
      userId: USER_B,
      vitalsSkipped: false,
      vitalsSkippedSyncPending: false,
    });
  });
});
