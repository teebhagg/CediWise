import { describe, expect, it, vi } from "vitest";

const { getUser, isAdmin, from, invoke } = vi.hoisted(() => ({
  getUser: vi.fn(),
  isAdmin: vi.fn(),
  from: vi.fn(),
  invoke: vi.fn(),
}));

// React only memoizes inside a server render; emulate one render here.
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T,>(fn: () => T) => {
    let hit: { value: T } | undefined;
    return () => (hit ??= { value: fn() }).value;
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/lib/auth", () => ({ isAdmin }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from, functions: { invoke } }),
}));

import { fetchSubscriptionMetrics, fetchTierDistribution } from "@/lib/actions/subscriptions";

describe("reads within one server render", () => {
  it("checks the admin and loads subscriptions once", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "admin" } } });
    isAdmin.mockResolvedValue(true);
    from.mockReturnValue({
      select: async () => ({ data: [{ plan: "free", status: "active" }], error: null }),
    });
    invoke.mockResolvedValue({ data: null, error: new Error("no catalog") });

    await Promise.all([fetchSubscriptionMetrics(), fetchTierDistribution()]);

    expect(getUser).toHaveBeenCalledOnce();
    expect(from).toHaveBeenCalledOnce();
    expect(invoke).toHaveBeenCalledOnce();
  });
});
