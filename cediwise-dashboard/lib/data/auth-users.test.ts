import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireAdminActionUser, createAdminClient, listUsers } = vi.hoisted(() => ({
  requireAdminActionUser: vi.fn(),
  createAdminClient: vi.fn(),
  listUsers: vi.fn(),
}));

vi.mock("@/lib/admin-action-auth", () => ({ requireAdminActionUser }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

import { getCachedAuthUsers } from "./auth-users";

describe("cached auth users authorization", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    createAdminClient.mockReturnValue({ auth: { admin: { listUsers } } });
  });

  it("denies access before creating a privileged client", async () => {
    requireAdminActionUser.mockRejectedValue(new Error("Unauthorized"));
    await expect(getCachedAuthUsers()).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("reads users after administrator verification", async () => {
    requireAdminActionUser.mockResolvedValue({ id: "admin" });
    listUsers.mockResolvedValue({ data: { users: [{ id: "synthetic-user" }] }, error: null });
    await expect(getCachedAuthUsers()).resolves.toEqual([{ id: "synthetic-user" }]);
    expect(listUsers).toHaveBeenCalledWith({ page: 1, perPage: 1000 });
  });
});
