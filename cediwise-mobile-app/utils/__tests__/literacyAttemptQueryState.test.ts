import {
  loadPreviousAttemptState,
  loadQuizComparisonState,
} from "@/utils/literacyAttemptQueryState";

describe("literacy attempt query view states", () => {
  it("shows the unavailable comparison state when the RPC rejects", async () => {
    await expect(loadQuizComparisonState(async () => { throw new Error("offline"); })).resolves.toEqual({
      loading: false,
      threshold: false,
      percentile: null,
      error: true,
    });
  });

  it("keeps a returned RPC error in the unavailable state", async () => {
    await expect(loadQuizComparisonState(() => Promise.resolve({ data: null, error: new Error("RPC failed") }))).resolves.toEqual({
      loading: false,
      threshold: false,
      percentile: null,
      error: true,
    });
  });

  it("aborts and returns an unavailable state when the RPC times out", async () => {
    jest.useFakeTimers();
    try {
      let requestSignal: AbortSignal | undefined;
      const request = (signal: AbortSignal) => {
        requestSignal = signal;
        return new Promise<never>(() => {});
      };

      const result = loadQuizComparisonState(request, 50);
      await jest.advanceTimersByTimeAsync(50);

      await expect(result).resolves.toEqual({
        loading: false,
        threshold: false,
        percentile: null,
        error: true,
      });
      expect(requestSignal?.aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it("preserves the cohort response for a successful RPC", async () => {
    await expect(loadQuizComparisonState(() => Promise.resolve({
      data: [{ threshold_met: true, percentile: 42 }],
      error: null,
    }))).resolves.toEqual({ loading: false, threshold: true, percentile: 42, error: false });
  });

  it("shows quiz history as unavailable when its request rejects", async () => {
    await expect(loadPreviousAttemptState(async () => { throw new Error("offline"); })).resolves.toEqual({
      previousScore: null,
      status: "unavailable",
    });
  });

  it("keeps an empty successful history distinct from a failed request", async () => {
    await expect(loadPreviousAttemptState(() => Promise.resolve({ data: [], error: null }))).resolves.toEqual({
      previousScore: null,
      status: "loaded",
    });
  });

  it("converts the previous score from the returned row", async () => {
    await expect(loadPreviousAttemptState(() => Promise.resolve({ data: [{ score: "0.75" }], error: null }))).resolves.toEqual({
      previousScore: 0.75,
      status: "loaded",
    });
  });
});
