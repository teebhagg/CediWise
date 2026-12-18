/**
 * A hydrate can fail transiently when a local write lands mid-hydrate
 * ("Budget mutation queue changed during hydration"). Nothing retried it, so
 * the server's cycle never reached a cleared device. The retry helper must
 * re-run a failed hydrate and report success only when a run actually succeeds.
 */
import { hydrateBudgetStateWithRetry, type HydrateResult } from "@/utils/budgetHydrate";

const noWait = async () => undefined;

describe("hydrateBudgetStateWithRetry", () => {
  it("retries a transient failure and returns the later success", async () => {
    const run = jest
      .fn<Promise<HydrateResult>, []>()
      .mockResolvedValueOnce({ ok: false, error: "Budget mutation queue changed during hydration" })
      .mockResolvedValueOnce({ ok: true, hydrated: true });
    const result = await hydrateBudgetStateWithRetry(run, { attempts: 3, wait: noWait });
    expect(result).toEqual({ ok: true, hydrated: true });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("does not retry an offline result", async () => {
    const run = jest.fn<Promise<HydrateResult>, []>().mockResolvedValue({ ok: true, hydrated: false, reason: "offline" });
    const result = await hydrateBudgetStateWithRetry(run, { attempts: 3, wait: noWait });
    expect(result).toEqual({ ok: true, hydrated: false, reason: "offline" });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("returns the last failure after exhausting attempts instead of throwing", async () => {
    const run = jest.fn<Promise<HydrateResult>, []>().mockResolvedValue({ ok: false, error: "still changing" });
    const result = await hydrateBudgetStateWithRetry(run, { attempts: 3, wait: noWait });
    expect(result).toEqual({ ok: false, error: "still changing" });
    expect(run).toHaveBeenCalledTimes(3);
  });
});
