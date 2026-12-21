import { createSingleFlightRequest } from "../singleFlight";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("createSingleFlightRequest", () => {
  it("shares an in-flight request across consumers and allows a later refresh", async () => {
    const first = deferred<string>();
    const load = jest.fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce("new catalog");
    const request = createSingleFlightRequest(load);

    const olderConsumer = request();
    const otherConsumer = request();
    expect(load).toHaveBeenCalledTimes(1);
    first.resolve("catalog");
    await expect(Promise.all([olderConsumer, otherConsumer])).resolves.toEqual(["catalog", "catalog"]);

    await expect(request()).resolves.toBe("new catalog");
    expect(load).toHaveBeenCalledTimes(2);
  });
});
