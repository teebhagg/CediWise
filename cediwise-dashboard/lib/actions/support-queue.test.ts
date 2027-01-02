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
const COLLEAGUE = "00000000-0000-4000-8000-000000000002";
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

  it("assigns an open case to the signed-in admin and starts it", async () => {
    use([{ id: CASE_ID, status: "open", assignee_user_id: null, reason_code: "billing_question" }]);
    await takeSupportCase({ caseId: CASE_ID, requestKey: KEY });
    expect(rpc).toHaveBeenCalledWith("admin_update_support_case", {
      p_case_id: CASE_ID,
      p_changes: { assigneeUserId: ME, status: "in_progress", requestKey: KEY },
      p_reason_code: "billing_question",
      p_actor_user_id: ME,
    });
  });

  it("does not restart a case that is waiting on the customer", async () => {
    use([{ id: CASE_ID, status: "waiting", assignee_user_id: null, reason_code: "other" }]);
    await takeSupportCase({ caseId: CASE_ID, requestKey: KEY });
    expect(rpc.mock.calls[0][1].p_changes).toEqual({ assigneeUserId: ME, requestKey: KEY });
  });

  it("does not take a case from a colleague", async () => {
    use([{ id: CASE_ID, status: "in_progress", assignee_user_id: COLLEAGUE, reason_code: "other" }]);
    await expect(takeSupportCase({ caseId: CASE_ID, requestKey: KEY })).rejects.toThrow("already taken");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("succeeds without a second change when the case is already mine", async () => {
    use([{ id: CASE_ID, status: "in_progress", assignee_user_id: ME, reason_code: "other" }]);
    await expect(takeSupportCase({ caseId: CASE_ID, requestKey: KEY })).resolves.toEqual({ success: true });
    expect(rpc).not.toHaveBeenCalled();
  });
});
