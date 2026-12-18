import { confirmExpenseDelete } from "../expenseDeleteFlow";

const tx = { id: "tx-1", version: 3 };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function steps(overrides: Partial<Parameters<typeof confirmExpenseDelete>[1]> = {}) {
  return {
    close: jest.fn(),
    remove: jest.fn(async () => undefined),
    refresh: jest.fn(),
    onError: jest.fn(),
    onSuccess: jest.fn(),
    ...overrides,
  };
}

describe("confirmExpenseDelete", () => {
  it("closes the confirm before the delete request finishes", async () => {
    const request = deferred<void>();
    const s = steps({ remove: jest.fn(() => request.promise) });

    const running = confirmExpenseDelete(tx, s);

    expect(s.close).toHaveBeenCalledTimes(1);
    expect(s.remove).toHaveBeenCalledWith(tx);
    expect(s.onSuccess).not.toHaveBeenCalled();

    request.resolve(undefined);
    await running;
    expect(s.onSuccess).toHaveBeenCalledTimes(1);
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  it("reports a sync error from the delete result and keeps the list refreshed", async () => {
    const s = steps({ remove: jest.fn(async () => ({ syncError: "Sign in again to save your change." })) });

    await confirmExpenseDelete(tx, s);

    expect(s.close).toHaveBeenCalledTimes(1);
    expect(s.refresh).toHaveBeenCalledTimes(1);
    expect(s.onError).toHaveBeenCalledWith("Sign in again to save your change.");
    expect(s.onSuccess).not.toHaveBeenCalled();
  });

  it("reports a delete saved on this device as queued, not as an error", async () => {
    const s = steps({ remove: jest.fn(async () => ({ syncError: "Couldn't connect to CediWise.", retryable: true })), onQueued: jest.fn() });

    await confirmExpenseDelete(tx, s);

    expect(s.onQueued).toHaveBeenCalledWith("Couldn't connect to CediWise.");
    expect(s.onError).not.toHaveBeenCalled();
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  it("reports a thrown error with its message and does not refresh", async () => {
    const s = steps({ remove: jest.fn(async () => { throw new Error("Could not reach CediWise."); }) });

    await confirmExpenseDelete(tx, s);

    expect(s.close).toHaveBeenCalledTimes(1);
    expect(s.onError).toHaveBeenCalledWith("Could not reach CediWise.");
    expect(s.refresh).not.toHaveBeenCalled();
    expect(s.onSuccess).not.toHaveBeenCalled();
  });

  it("uses the generic message when a thrown value has no message", async () => {
    const s = steps({ remove: jest.fn(async () => { throw "boom"; }) });

    await confirmExpenseDelete(tx, s);

    expect(s.onError).toHaveBeenCalledWith("Delete failed. Try again.");
  });

  it("succeeds silently for a queued delete with no sync error", async () => {
    const s = steps();

    await confirmExpenseDelete(tx, s);

    expect(s.onError).not.toHaveBeenCalled();
    expect(s.onSuccess).toHaveBeenCalledTimes(1);
  });
});
