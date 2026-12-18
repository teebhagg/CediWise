/** @jest-environment node */

import { useProgressStore } from "../progressStore";

const mockEq = jest.fn();
const mockFrom = jest.fn(() => ({
  select: jest.fn(() => ({ eq: mockEq })),
}));

jest.mock("@/utils/supabase", () => ({
  supabase: {
    from: () => mockFrom(),
  },
}));

const savedProgressRow = {
  id: "progress-1",
  user_id: "user-A",
  lesson_id: "lesson-1",
  completed_at: "2026-11-28T10:00:00.000Z",
  quiz_score: 0.8,
  quiz_attempted_at: "2026-11-28T10:00:00.000Z",
  created_at: "2026-11-28T10:00:00.000Z",
  updated_at: "2026-11-28T10:00:00.000Z",
};

describe("progressStore load status", () => {
  beforeEach(() => {
    mockEq.mockReset();
    mockFrom.mockClear();
    useProgressStore.setState({
      userId: null,
      progress: {},
      loading: false,
      loadStatus: "idle",
      loadError: null,
      lastLoadedAt: null,
    });
  });

  it("marks an empty successful response as loaded, not unavailable", async () => {
    mockEq.mockResolvedValue({ data: [], error: null });

    await useProgressStore.getState().initForUser("user-A");

    const state = useProgressStore.getState();
    expect(state.progress).toEqual({});
    expect(state.loadStatus).toBe("loaded");
    expect(state.loadError).toBeNull();
    expect(state.lastLoadedAt).not.toBeNull();
  });

  it("reports a failed initial read instead of treating it as no progress", async () => {
    mockEq.mockResolvedValue({ data: null, error: new Error("network unavailable") });

    await useProgressStore.getState().initForUser("user-A");

    const state = useProgressStore.getState();
    expect(state.progress).toEqual({});
    expect(state.loadStatus).toBe("error");
    expect(state.loadError).toMatch(/couldn't load/i);
    expect(state.lastLoadedAt).toBeNull();
  });

  it("retains last-known progress after a read failure and replaces it after retry succeeds", async () => {
    mockEq.mockResolvedValueOnce({ data: [savedProgressRow], error: null });
    await useProgressStore.getState().initForUser("user-A");
    const lastLoadedAt = useProgressStore.getState().lastLoadedAt;
    const expectedProgress = useProgressStore.getState().progress;

    mockEq.mockResolvedValueOnce({ data: null, error: new Error("network unavailable") });
    await useProgressStore.getState().loadProgress();

    expect(useProgressStore.getState().progress).toEqual(expectedProgress);
    expect(useProgressStore.getState().loadStatus).toBe("error");
    expect(useProgressStore.getState().lastLoadedAt).toBe(lastLoadedAt);

    mockEq.mockResolvedValueOnce({ data: [], error: null });
    await useProgressStore.getState().loadProgress();

    expect(useProgressStore.getState().progress).toEqual({});
    expect(useProgressStore.getState().loadStatus).toBe("loaded");
    expect(useProgressStore.getState().loadError).toBeNull();
  });

  it("clears one user's cached progress when switching accounts", async () => {
    mockEq.mockResolvedValueOnce({ data: [savedProgressRow], error: null });
    await useProgressStore.getState().initForUser("user-A");

    mockEq.mockResolvedValueOnce({ data: null, error: new Error("network unavailable") });
    await useProgressStore.getState().initForUser("user-B");

    const state = useProgressStore.getState();
    expect(state.userId).toBe("user-B");
    expect(state.progress).toEqual({});
    expect(state.lastLoadedAt).toBeNull();
    expect(state.loadStatus).toBe("error");
  });
});

describe("progressStore read timeout", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockEq.mockReset();
    useProgressStore.setState({
      userId: null, progress: {}, loading: false, loadStatus: "idle", loadError: null, lastLoadedAt: null,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("surfaces a read that never answers as an error instead of staying loading or showing zero", async () => {
    mockEq.mockReturnValue(new Promise(() => {}));

    const pending = useProgressStore.getState().initForUser("user-A");
    await jest.advanceTimersByTimeAsync(10_000);
    await pending;

    const state = useProgressStore.getState();
    expect(state.loadStatus).toBe("error");
    expect(state.lastLoadedAt).toBeNull();
    expect(state.loadError).toMatch(/Couldn't load your learning progress/);
  });
});
