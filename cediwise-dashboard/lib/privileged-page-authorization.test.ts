import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireAdminActionUser, createAdminClient } = vi.hoisted(() => ({
  requireAdminActionUser: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock("@/lib/admin-action-auth", () => ({ requireAdminActionUser }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

import UserDetailPage from "@/app/(dashboard)/users/[id]/page";
import LearningDataPage from "@/app/(dashboard)/learning-data/page";

describe.each([
  ["user detail", () => UserDetailPage({ params: Promise.resolve({ id: "synthetic-id" }) })],
  ["learning data", () => LearningDataPage()],
])("%s page authorization", (_name, renderPage) => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("rejects unauthorized requests before creating the privileged client", async () => {
    requireAdminActionUser.mockRejectedValue(new Error("Unauthorized"));
    await expect(renderPage()).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("reaches the privileged client after administrator verification", async () => {
    requireAdminActionUser.mockResolvedValue({ id: "admin" });
    createAdminClient.mockImplementation(() => { throw new Error("client reached"); });
    await expect(renderPage()).rejects.toThrow("client reached");
    expect(requireAdminActionUser).toHaveBeenCalledOnce();
    expect(createAdminClient).toHaveBeenCalledOnce();
  });
});
