import { retryOnStateRevisionChange } from "../budgetMutationBase";

const REVISION_ERROR = new Error("Budget state changed while saving; reload the latest state and retry.");

describe("retryOnStateRevisionChange (X1: revision race on Use mine)", () => {
  it("retries after a revision change and returns the later result", async () => {
    const run = jest.fn().mockRejectedValueOnce(REVISION_ERROR).mockResolvedValueOnce({ ok: true });
    await expect(retryOnStateRevisionChange(run)).resolves.toEqual({ ok: true });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("refreshes the state before each retry", async () => {
    const order: string[] = [];
    const run = jest.fn(async () => {
      order.push("run");
      if (order.filter((x) => x === "run").length === 1) throw REVISION_ERROR;
      return { ok: true };
    });
    const onChanged = jest.fn(async () => { order.push("reload"); });
    await expect(retryOnStateRevisionChange(run, 3, onChanged)).resolves.toEqual({ ok: true });
    expect(order).toEqual(["run", "reload", "run"]);
  });

  it("does not retry other errors", async () => {
    const other = new Error("Network request failed");
    const run = jest.fn().mockRejectedValue(other);
    await expect(retryOnStateRevisionChange(run)).rejects.toBe(other);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("gives up after the attempt limit", async () => {
    const run = jest.fn().mockRejectedValue(REVISION_ERROR);
    await expect(retryOnStateRevisionChange(run, 3)).rejects.toBe(REVISION_ERROR);
    expect(run).toHaveBeenCalledTimes(3);
  });
});
