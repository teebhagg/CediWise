import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, requireAdminActionUser, rpc } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  requireAdminActionUser: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/admin-action-auth", () => ({ requireAdminActionUser }));

import { fetchScamGameAnalytics } from "./scam-game";

describe("Real or Scam analytics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createAdminClient.mockReturnValue({ rpc });
    rpc.mockResolvedValue({ data: { totals: { runs: 1 } }, error: null });
  });

  it("refuses a non-admin before touching the database", async () => {
    requireAdminActionUser.mockRejectedValue(new Error("Unauthorized"));
    await expect(fetchScamGameAnalytics()).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("asks for the requested window, capped at a year", async () => {
    requireAdminActionUser.mockResolvedValue({ id: "admin" });
    await fetchScamGameAnalytics(9999);
    const since = Date.parse(rpc.mock.calls[0][1].p_since);
    expect(Math.round((Date.now() - since) / 86_400_000)).toBe(365);
  });
});
