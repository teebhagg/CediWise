import { withReadTimeout } from "@/utils/withReadTimeout";

describe("withReadTimeout", () => {
  afterEach(() => jest.useRealTimers());

  it("resolves with the request value before the timeout", async () => {
    await expect(withReadTimeout(Promise.resolve(42), 1000)).resolves.toBe(42);
  });

  it("rejects when the request never settles", async () => {
    jest.useFakeTimers();
    const pending = withReadTimeout(new Promise(() => undefined), 500);
    jest.advanceTimersByTime(500);
    await expect(pending).rejects.toThrow("Read timed out");
  });
});
