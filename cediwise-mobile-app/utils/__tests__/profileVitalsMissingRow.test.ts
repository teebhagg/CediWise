import { fetchProfileVitalsRemote } from "../profileVitals";

const mockGetSession = jest.fn();
const mockRead = jest.fn();
jest.mock("../supabase", () => ({ supabase: { auth: { getSession: () => mockGetSession() } } }));
jest.mock("../profileRead", () => ({ readProfileFields: () => mockRead() }));
jest.mock("@react-native-async-storage/async-storage", () => ({ __esModule: true, default: {} }));
jest.mock("../featureFlags", () => ({}));

describe("fetchProfileVitalsRemote without a row", () => {
  beforeEach(() => mockRead.mockResolvedValue({ data: null, error: null }));

  it("reports no profile for the signed-in user", async () => {
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: "user-A" } } } });
    await expect(fetchProfileVitalsRemote("user-A")).resolves.toBeNull();
  });

  it.each([null, { user: { id: "user-B" } }])("fails instead of guessing when the session does not match", async (session) => {
    mockGetSession.mockResolvedValue({ data: { session } });
    await expect(fetchProfileVitalsRemote("user-A")).rejects.toThrow("session");
  });
});
