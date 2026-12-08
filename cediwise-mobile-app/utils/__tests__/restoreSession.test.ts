import { restoreMissingSession } from "../restoreSession";

describe("restoring a session lost by an offline launch", () => {
  it("restores when the client has no session", async () => {
    const restore = jest.fn().mockResolvedValue(null);
    await restoreMissingSession({ getSession: async () => ({ data: { session: null } }) }, restore);
    expect(restore).toHaveBeenCalledTimes(1);
  });

  it("leaves a live session alone", async () => {
    const restore = jest.fn();
    await restoreMissingSession({ getSession: async () => ({ data: { session: {} } }) }, restore);
    expect(restore).not.toHaveBeenCalled();
  });
});
