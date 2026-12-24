import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, requireAdminActionUser, revalidatePath } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  requireAdminActionUser: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/admin-action-auth", () => ({ requireAdminActionUser }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  createSupportCase,
  listSupportCaseAssignees,
  listSupportCaseEvents,
  listSupportCases,
  updateSupportCase,
} from "./support-cases";

const USER_ID = "00000000-0000-0000-0000-000000000111";
const ADMIN_ID = "00000000-0000-0000-0000-000000000222";
const CASE_ID = "00000000-0000-0000-0000-000000000333";

function queryBuilder(result: { data: unknown; error: unknown; count?: number }) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "range", "or"]) {
    builder[method] = vi.fn(() => builder);
  }
  builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return builder;
}

describe("support case server actions", () => {
  const rpc = vi.fn();
  const from = vi.fn();
  const getUserById = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminActionUser.mockResolvedValue({ id: ADMIN_ID });
    rpc.mockResolvedValue({ data: CASE_ID, error: null });
    from.mockImplementation((table: string) => {
      if (table === "support_cases") return queryBuilder({ data: [], error: null, count: 0 });
      if (table === "support_case_events") return queryBuilder({ data: [], error: null });
      if (table === "admin_users") return queryBuilder({ data: [], error: null });
      throw new Error(`Unexpected table: ${table}`);
    });
    getUserById.mockResolvedValue({
      data: { user: { id: ADMIN_ID, email: "admin@example.com", user_metadata: { full_name: "Founder" } } },
      error: null,
    });
    createAdminClient.mockReturnValue({ rpc, from, auth: { admin: { getUserById } } });
  });

  it("creates a linked case atomically through the database RPC", async () => {
    await expect(createSupportCase({
      creationKey: "00000000-0000-0000-0000-000000000555",
      userId: USER_ID,
      priority: "high",
      reasonCode: "account_access",
    })).resolves.toEqual({ caseId: CASE_ID });

    expect(rpc).toHaveBeenCalledWith("admin_create_support_case", {
      p_user_id: USER_ID,
      p_feedback_id: null,
      p_website_report_id: null,
      p_priority: "high",
      p_reason_code: "account_access",
      p_actor_user_id: ADMIN_ID,
      p_creation_key: "00000000-0000-0000-0000-000000000555",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/support-cases");
  });

  it.each([
    ["missing source", { creationKey: CASE_ID, priority: "normal", reasonCode: "other" }],
    ["invalid source ID", { creationKey: CASE_ID, userId: "invalid", priority: "normal", reasonCode: "other" }],
    ["invalid priority", { creationKey: CASE_ID, userId: USER_ID, priority: "highest", reasonCode: "other" }],
    ["invalid reason", { creationKey: CASE_ID, userId: USER_ID, priority: "normal", reasonCode: "free_text" }],
  ])("rejects %s before issuing a database request", async (_label, input) => {
    await expect(createSupportCase(input as Parameters<typeof createSupportCase>[0])).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("updates only changed case fields and sends the required actor and reason", async () => {
    await expect(updateSupportCase({
      caseId: CASE_ID,
      requestKey: "00000000-0000-0000-0000-000000000555",
      changes: { status: "resolved", assigneeUserId: null },
      reasonCode: "support_request",
    })).resolves.toEqual({ success: true });
    expect(rpc).toHaveBeenCalledWith("admin_update_support_case", {
      p_case_id: CASE_ID,
      p_changes: { status: "resolved", assigneeUserId: null, requestKey: "00000000-0000-0000-0000-000000000555" },
      p_reason_code: "support_request",
      p_actor_user_id: ADMIN_ID,
    });
  });

  it.each([
    ["empty changes", { caseId: CASE_ID, requestKey: "00000000-0000-0000-0000-000000000555", changes: {}, reasonCode: "other" }],
    ["invalid case ID", { caseId: "bad", requestKey: "00000000-0000-0000-0000-000000000555", changes: { status: "closed" }, reasonCode: "other" }],
    ["missing update key", { caseId: CASE_ID, changes: { status: "closed" }, reasonCode: "other" }],
    ["invalid update key", { caseId: CASE_ID, requestKey: "bad", changes: { status: "closed" }, reasonCode: "other" }],
    ["invalid status", { caseId: CASE_ID, requestKey: "00000000-0000-0000-0000-000000000555", changes: { status: "deleted" }, reasonCode: "other" }],
    ["invalid assignee ID", { caseId: CASE_ID, requestKey: "00000000-0000-0000-0000-000000000555", changes: { assigneeUserId: "bad" }, reasonCode: "other" }],
    ["invalid reason", { caseId: CASE_ID, requestKey: "00000000-0000-0000-0000-000000000555", changes: { status: "closed" }, reasonCode: "notes" }],
  ])("rejects %s before the database call", async (_label, input) => {
    await expect(updateSupportCase(input as Parameters<typeof updateSupportCase>[0])).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns a bounded case page with masked source details left for the linked record", async () => {
    from.mockImplementation((table: string) => table === "support_cases"
      ? queryBuilder({ data: [{
        id: CASE_ID,
        user_id: USER_ID,
        feedback_id: null,
        website_report_id: null,
        status: "open",
        priority: "normal",
        assignee_user_id: ADMIN_ID,
        reason_code: "support_request",
        created_by: ADMIN_ID,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
        closed_at: null,
      }], error: null, count: 101 })
      : queryBuilder({ data: [], error: null }));

    const result = await listSupportCases(2, 10, "open");
    expect(result.total).toBe(101);
    expect(result.data[0]).toMatchObject({ linkedUser: { name: "Founder", email: "a***@example.com" }, assignee: { email: "a***@example.com" } });
    expect(getUserById).toHaveBeenCalledTimes(2);
  });

  it("returns only administrators from the assignment list", async () => {
    from.mockImplementation((table: string) => table === "admin_users"
      ? queryBuilder({ data: [{ user_id: ADMIN_ID }], error: null })
      : queryBuilder({ data: [], error: null }));

    await expect(listSupportCaseAssignees()).resolves.toEqual([
      { id: ADMIN_ID, name: "Founder", email: "a***@example.com" },
    ]);
  });

  it("loads a bounded append-only history page with actor identity", async () => {
    from.mockImplementation((table: string) => table === "support_case_events"
      ? queryBuilder({ data: [{
        id: "00000000-0000-0000-0000-000000000444",
        case_id: CASE_ID,
        actor_user_id: ADMIN_ID,
        event_type: "created",
        reason_code: "support_request",
        old_values: null,
        new_values: { status: "open" },
        created_at: "2026-01-01T00:00:00Z",
      }], error: null })
      : queryBuilder({ data: [], error: null }));

    await expect(listSupportCaseEvents(CASE_ID)).resolves.toMatchObject({
      data: [{ case_id: CASE_ID, actor: { name: "Founder" }, new_values: { status: "open" } }],
      hasMore: false,
    });
  });

  it("requests only one bounded cursor page and signals older events", async () => {
    const events = Array.from({ length: 51 }, (_, index) => ({
      id: `00000000-0000-0000-0000-${String(index + 1000).padStart(12, "0")}`,
      case_id: CASE_ID,
      actor_user_id: null,
      event_type: "updated",
      reason_code: "other",
      old_values: null,
      new_values: {},
      created_at: "2026-01-01T00:00:00Z",
    }));
    const builder = queryBuilder({ data: events, error: null });
    from.mockReturnValue(builder);

    const cursor = { createdAt: "2026-01-01T00:00:00.123456+00:00", id: "00000000-0000-0000-0000-000000000999" };
    const result = await listSupportCaseEvents(CASE_ID, cursor);
    expect(result.data).toHaveLength(50);
    expect(result.hasMore).toBe(true);
    expect(builder.range).toHaveBeenCalledWith(0, 50);
    expect(builder.or).toHaveBeenCalledWith("created_at.lt.2026-01-01T00:00:00.123456+00:00,and(created_at.eq.2026-01-01T00:00:00.123456+00:00,id.lt.00000000-0000-0000-0000-000000000999)");
  });

  it("rejects malformed history cursors before querying", async () => {
    await expect(listSupportCaseEvents(CASE_ID, { createdAt: "not-a-date", id: "bad" })).rejects.toThrow("Invalid support case history cursor.");
    expect(from).not.toHaveBeenCalled();
  });
});
