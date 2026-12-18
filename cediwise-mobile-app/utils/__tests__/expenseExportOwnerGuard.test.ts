import { createExportOwnerGuard } from "../expenseExportOwnerGuard";

describe("createExportOwnerGuard", () => {
  it("checks a local-ledger export against the signed-in user without a network call", async () => {
    const verifyServerOwner = jest.fn(async () => {
      throw new Error("Couldn't connect to CediWise.");
    });
    const guard = createExportOwnerGuard({
      source: "local",
      ownerId: "user-1",
      currentUserId: () => "user-1",
      verifyServerOwner,
    });

    await expect(guard()).resolves.toBeUndefined();
    expect(verifyServerOwner).not.toHaveBeenCalled();
  });

  it("rejects a local-ledger export when the signed-in user changed", async () => {
    const verifyServerOwner = jest.fn(async () => undefined);
    const guard = createExportOwnerGuard({
      source: "local",
      ownerId: "user-1",
      currentUserId: () => "user-2",
      verifyServerOwner,
    });

    await expect(guard()).rejects.toThrow("Your account changed. Reload expenses to continue.");
    expect(verifyServerOwner).not.toHaveBeenCalled();
  });

  it("rejects a local-ledger export when no user is signed in", async () => {
    const guard = createExportOwnerGuard({
      source: "local",
      ownerId: "user-1",
      currentUserId: () => null,
      verifyServerOwner: async () => undefined,
    });

    await expect(guard()).rejects.toThrow("Your account changed. Reload expenses to continue.");
  });

  it("keeps the server owner check for exports loaded from the server", async () => {
    const verifyServerOwner = jest.fn(async () => undefined);
    const guard = createExportOwnerGuard({
      source: "server",
      ownerId: "user-1",
      currentUserId: () => "user-1",
      verifyServerOwner,
    });

    await guard();
    expect(verifyServerOwner).toHaveBeenCalledWith("user-1");
  });

  it("surfaces a server owner check failure for server exports", async () => {
    const guard = createExportOwnerGuard({
      source: "server",
      ownerId: "user-1",
      currentUserId: () => "user-1",
      verifyServerOwner: async () => {
        throw new Error("Your account changed. Reload expenses to continue.");
      },
    });

    await expect(guard()).rejects.toThrow("Your account changed. Reload expenses to continue.");
  });
});
