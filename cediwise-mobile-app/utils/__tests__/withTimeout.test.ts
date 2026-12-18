import { withTimeout } from "../withTimeout";

describe("withTimeout", () => {
  it("resolves with the value when the request settles in time", async () => {
    await expect(withTimeout(Promise.resolve(42), 1000)).resolves.toBe(42);
  });

  it("rejects when a dead request never settles", async () => {
    jest.useFakeTimers();
    const pending = new Promise<number>(() => {});
    const result = withTimeout(pending, 8000, "timed out");
    jest.advanceTimersByTime(8000);
    await expect(result).rejects.toThrow("timed out");
    jest.useRealTimers();
  });
});
