import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, requireAdminActionUser, invoke } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  requireAdminActionUser: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/admin-action-auth", () => ({ requireAdminActionUser }));

import { fetchTaxSourcePreview } from "./tax-source-actions";

describe("tax source preview action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminActionUser.mockResolvedValue({ id: "admin-1" });
    createAdminClient.mockReturnValue({ functions: { invoke } });
  });

  it("calls only the dedicated Edge Function after the admin guard", async () => {
    const preview = { country: "ghana", year: 2026 };
    invoke.mockResolvedValue({ data: preview, error: null });
    await expect(fetchTaxSourcePreview()).resolves.toEqual({ data: preview });
    expect(requireAdminActionUser).toHaveBeenCalledOnce();
    expect(createAdminClient).toHaveBeenCalledOnce();
    expect(invoke).toHaveBeenCalledWith("tax-source-preview", { body: {} });
  });

  it("does not invoke the service client when the admin guard rejects", async () => {
    requireAdminActionUser.mockRejectedValue(new Error("Unauthorized"));
    await expect(fetchTaxSourcePreview()).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("shows the sanitized Edge Function failure returned by the server", async () => {
    invoke.mockResolvedValue({
      data: null,
      error: Object.assign(new Error("Edge Function returned a non-2xx status code"), {
        context: new Response(JSON.stringify({ error: "fetch failed" }), { status: 502 }),
      }),
    });
    await expect(fetchTaxSourcePreview()).resolves.toEqual({ error: "fetch failed" });
  });

  it("surfaces gateway error messages when the function has not been registered", async () => {
    invoke.mockResolvedValue({
      data: null,
      error: Object.assign(new Error("Edge Function returned a non-2xx status code"), {
        context: new Response(JSON.stringify({ message: "Function not found" }), { status: 404 }),
      }),
    });
    await expect(fetchTaxSourcePreview()).resolves.toEqual({ error: "Function not found" });
  });
});
