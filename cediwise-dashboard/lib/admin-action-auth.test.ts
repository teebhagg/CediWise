import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, isAdmin } = vi.hoisted(() => ({
  createClient: vi.fn(),
  isAdmin: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ isAdmin }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

import { requireAdminActionUser } from "./admin-action-auth";

describe("requireAdminActionUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "admin-1", email: "admin@example.com" } } }) },
    });
    isAdmin.mockResolvedValue(false);
  });

  it("rejects an anonymous request", async () => {
    createClient.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) } });

    await expect(requireAdminActionUser()).rejects.toThrow("Unauthorized");
    expect(isAdmin).not.toHaveBeenCalled();
  });

  it("rejects an invalid session reported by Supabase", async () => {
    createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: new Error("Invalid JWT"),
        }),
      },
    });

    await expect(requireAdminActionUser()).rejects.toThrow("Unauthorized");
    expect(isAdmin).not.toHaveBeenCalled();
  });

  it("rejects a signed-in non-admin", async () => {
    await expect(requireAdminActionUser()).rejects.toThrow("Unauthorized");
    expect(isAdmin).toHaveBeenCalledWith("admin-1", "admin@example.com");
  });

  it("returns the authenticated user when the administrator check succeeds", async () => {
    isAdmin.mockResolvedValue(true);
    await expect(requireAdminActionUser()).resolves.toMatchObject({ id: "admin-1" });
  });
});
