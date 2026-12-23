import { beforeEach, describe, expect, it, vi } from "vitest";

const { isAdmin, redirect } = vi.hoisted(() => ({
  isAdmin: vi.fn(),
  redirect: vi.fn((url: string) => { throw new Error(`redirect:${url}`); }),
}));

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/auth", () => ({ isAdmin }));
vi.mock("@/components/dashboard/app-shell", () => ({ AppShell: () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
}));

import DashboardLayout from "@/app/(dashboard)/layout";

describe("dashboard layout admin check", () => {
  beforeEach(() => {
    isAdmin.mockReset();
  });

  it("says unauthorized for a non-admin", async () => {
    isAdmin.mockResolvedValue(false);
    await expect(DashboardLayout({ children: null })).rejects.toThrow("redirect:/login?error=unauthorized");
  });

  it("says unavailable, and still denies, when the lookup fails", async () => {
    isAdmin.mockRejectedValue(new Error("down"));
    await expect(DashboardLayout({ children: null })).rejects.toThrow("redirect:/login?error=unavailable");
  });
});
