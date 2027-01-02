const mockInvoke = jest.fn();
jest.mock("@/utils/supabase", () => ({ supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } } }));
jest.mock("@/utils/analytics", () => ({ analytics: new Proxy({}, { get: () => jest.fn() }) }));
jest.mock("@react-native-async-storage/async-storage", () => ({ setItem: jest.fn(async () => undefined), getItem: jest.fn(async () => null) }));

import { useAIAnalysisStore } from "@/stores/aiAnalysisStore";

const ask = (fingerprint: string) =>
  useAIAnalysisStore.getState().fetchAnalysis({ userId: "u1", accessToken: "t", fingerprint });

describe("AI budget analysis requests", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    useAIAnalysisStore.getState().clear();
  });

  it("sends one request when two screens ask for the same budget at once", async () => {
    mockInvoke.mockResolvedValue({ data: { error: "x" }, error: null });
    await Promise.all([ask("a"), ask("a")]);
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it("asks again after a failure and when the budget changed", async () => {
    mockInvoke.mockResolvedValue({ data: { error: "x" }, error: null });
    await ask("a");
    await ask("a");
    await ask("b");
    expect(mockInvoke).toHaveBeenCalledTimes(3);
  });

  it("keeps the server's own error code so the screen can explain it", async () => {
    mockInvoke.mockResolvedValue({
      data: null,
      error: { message: "non-2xx", context: { status: 429, json: async () => ({ error: "ai_monthly_cost_limit_reached" }) } },
    });
    await ask("a");
    expect(useAIAnalysisStore.getState().error).toBe("ai_monthly_cost_limit_reached");
  });
});
