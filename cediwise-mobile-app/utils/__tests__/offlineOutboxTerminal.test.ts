import { isTerminalWriteError } from "@/utils/offlineOutbox";

describe("isTerminalWriteError", () => {
  it("treats foreign-key violations as terminal", () => {
    expect(isTerminalWriteError({ code: "23503" })).toBe(true);
  });

  it("keeps network and other errors retryable", () => {
    expect(isTerminalWriteError({ code: "PGRST000" })).toBe(false);
    expect(isTerminalWriteError({})).toBe(false);
    expect(isTerminalWriteError(null)).toBe(false);
  });
});
