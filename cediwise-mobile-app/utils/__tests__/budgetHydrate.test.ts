jest.mock("../connectivity", () => ({ isOnline: jest.fn() }));
jest.mock("../budgetHistoryCache", () => ({ suspendStagedBudgetProjection: jest.fn(async () => undefined) }));

import { hydrateBudgetStateFromRemote } from "../budgetHydrate";
import { isOnline } from "../connectivity";

describe("budget history hydration entry point", () => {
  it("does not start remote hydration while offline", async () => {
    (isOnline as jest.Mock).mockResolvedValue(false);
    await expect(hydrateBudgetStateFromRemote("user-A")).resolves.toEqual({
      ok: true,
      hydrated: false,
      reason: "offline",
    });
  });
});
