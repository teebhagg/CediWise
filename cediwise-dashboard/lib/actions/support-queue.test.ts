import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeAdmin } from "@/lib/test-utils/fake-admin";

const { createAdminClient, requireAdminActionUser } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  requireAdminActionUser: vi.fn(),
}));
vi.mock("@/lib/admin-action-auth", () => ({ requireAdminActionUser }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { listSupportQueue, takeSupportCase } from "./support-cases";

const ME = "00000000-0000-4000-8000-000000000001";
const CASE_ID = "00000000-0000-4000-8000-000000000003";
const KEY = "00000000-0000-4000-8000-000000000004";
const rpc = vi.fn();

function use(cases: Record<string, unknown>[]) {
  createAdminClient.mockReturnValue(createFakeAdmin({ support_cases: cases }, {
    rpc,
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, user_metadata: {} } }, error: null }) } },
  }));
}

describe("support queue", () => {
  beforeEach(() => {
    rpc.mockReset().mockResolvedValue({ data: null, error: null });
    requireAdminActionUser.mockResolvedValue({ id: ME });
  });

  it("puts urgent cases first, keeps the longest waiting first within a priority, and leaves out waiting cases", async () => {
    // The database returns these oldest first.
    use([
      { id: "old-normal", status: "open", priority: "normal" },
      { id: "waiting", status: "waiting", priority: "urgent" },
      { id: "new-normal", status: "in_progress", priority: "normal" },
      { id: "high", status: "open", priority: "high" },
      { id: "urgent", status: "open", priority: "urgent" },
      { id: "low", status: "open", priority: "low" },
    ]);
    const { data, viewerId } = await listSupportQueue(4);
    expect(data.map((item) => item.id)).toEqual(["urgent", "high", "old-normal", "new-normal"]);
    expect(viewerId).toBe(ME);
  });

  it("shows a new urgent case ahead of a long queue of older ones", async () => {
    use([
      ...Array.from({ length: 600 }, (_, index) => ({ id: `normal-${index}`, status: "open", priority: "normal" })),
      { id: "urgent", status: "open", priority: "urgent" },
    ]);
    const { data } = await listSupportQueue(3);
    expect(data.map((item) => item.id)).toEqual(["urgent", "normal-0", "normal-1"]);
  });

  it("takes a case for the signed-in admin in one database call", async () => {
    use([]);
    await expect(takeSupportCase({ caseId: CASE_ID, requestKey: KEY })).resolves.toEqual({ success: true });
    expect(rpc.mock.calls).toEqual([["admin_take_support_case", { p_case_id: CASE_ID, p_request_key: KEY, p_actor_user_id: ME }]]);
  });

  it("passes on the refusal when a colleague already has the case", async () => {
    use([]);
    rpc.mockResolvedValue({ data: null, error: { message: "Someone else has already taken this case. Refresh to see who." } });
    await expect(takeSupportCase({ caseId: CASE_ID, requestKey: KEY })).rejects.toThrow("already taken");
  });

  it("needs a request key", async () => {
    use([]);
    await expect(takeSupportCase({ caseId: CASE_ID, requestKey: "" })).rejects.toThrow("request key");
    expect(rpc).not.toHaveBeenCalled();
  });
});
