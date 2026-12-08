import { saveThenRefresh } from "../saveThenRefresh";

describe("saveThenRefresh", () => {
  it("returns after save and refresh both succeed", async () => {
    const save = jest.fn().mockResolvedValue("saved");
    const refresh = jest.fn().mockResolvedValue(undefined);

    await expect(saveThenRefresh(save, refresh)).resolves.toEqual({
      result: "saved",
      refreshed: true,
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps a refresh failure separate from the successful save", async () => {
    const refreshError = new Error("network unavailable");
    const save = jest.fn().mockResolvedValue("saved");
    const refresh = jest.fn().mockRejectedValue(refreshError);

    await expect(saveThenRefresh(save, refresh)).resolves.toEqual({
      result: "saved",
      refreshed: false,
      refreshError,
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("propagates save failures and skips refresh", async () => {
    const saveError = new Error("save rejected");
    const save = jest.fn().mockRejectedValue(saveError);
    const refresh = jest.fn();

    await expect(saveThenRefresh(save, refresh)).rejects.toBe(saveError);
    expect(refresh).not.toHaveBeenCalled();
  });
});
