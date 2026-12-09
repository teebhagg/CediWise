/**
 * Startup reads of the same profile row each select a different column set,
 * so identical-URL coalescing cannot merge them. Reads for one user requested
 * within the same short window must become one query selecting the union.
 */
import { createProfileBatcher } from "@/utils/profileBatch";

describe("createProfileBatcher", () => {
  it("sends one query for reads requested together and returns each caller its own columns", async () => {
    const fetchRow = jest.fn(async (_userId: string, _fields: string[]) => ({
      setup_completed: true, payday_day: 25, interests: ["x"], created_at: "2026-01-01",
    }));
    const read = createProfileBatcher(fetchRow, 5);
    const [a, b] = await Promise.all([
      read("u1", ["setup_completed"]),
      read("u1", ["payday_day", "interests"]),
    ]);
    expect(fetchRow).toHaveBeenCalledTimes(1);
    expect(fetchRow.mock.calls[0][1].sort()).toEqual(["interests", "payday_day", "setup_completed"]);
    expect(a).toEqual({ setup_completed: true });
    expect(b).toEqual({ payday_day: 25, interests: ["x"] });
  });

  it("keeps different users separate", async () => {
    const fetchRow = jest.fn(async () => ({ setup_completed: false }));
    const read = createProfileBatcher(fetchRow, 5);
    await Promise.all([read("u1", ["setup_completed"]), read("u2", ["setup_completed"])]);
    expect(fetchRow).toHaveBeenCalledTimes(2);
  });

  it("rejects every waiter when the query fails", async () => {
    const fetchRow = jest.fn(async () => { throw new Error("db down"); });
    const read = createProfileBatcher(fetchRow, 5);
    await expect(Promise.all([read("u1", ["a"]), read("u1", ["b"])])).rejects.toThrow("db down");
  });

  it("does not batch reads separated by more than the window", async () => {
    const fetchRow = jest.fn(async () => ({ a: 1 }));
    const read = createProfileBatcher(fetchRow, 5);
    await read("u1", ["a"]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await read("u1", ["a"]);
    expect(fetchRow).toHaveBeenCalledTimes(2);
  });
});
