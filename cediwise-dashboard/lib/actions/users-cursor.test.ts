import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, requireAdminActionUser } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  requireAdminActionUser: vi.fn(),
}));

vi.mock("@/lib/admin-action-auth", () => ({ requireAdminActionUser }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

import { listUsersWithProfiles } from "./users";

const pageResult = {
  users: [{ id: "00000000-0000-0000-0000-000000000999" }],
  total: 1205,
  hasPrevious: false,
  hasNext: true,
  previousCursor: null,
  nextCursor: { createdAt: "2026-01-01T00:00:00.000Z", id: "00000000-0000-0000-0000-000000000001" },
};

describe("cursor-paginated user directory action", () => {
  const rpc = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminActionUser.mockResolvedValue({ id: "admin-1" });
    rpc.mockResolvedValue({ data: pageResult, error: null });
    createAdminClient.mockReturnValue({ rpc });
  });

  it("sends bounded filters and cursor parameters to the database query", async () => {
    const cursor = { createdAt: "2026-01-01T00:00:00.000Z", id: "00000000-0000-0000-0000-000000000002" };
    const result = await listUsersWithProfiles(50, {
      search: "ama@example",
      tier: "budget",
      inactiveDays: 30,
    }, cursor, "next");

    expect(result).toEqual(pageResult);
    expect(rpc).toHaveBeenCalledWith("admin_list_users_page", {
      p_limit: 50,
      p_cursor_created_at: cursor.createdAt,
      p_cursor_id: cursor.id,
      p_direction: "next",
      p_filters: { search: "ama@example", tier: "budget", inactiveDays: 30 },
    });
  });

  it("preserves PostgreSQL microseconds in cursor timestamps", async () => {
    const timestamp = "2026-01-01T00:00:00.123456+00:00";
    await listUsersWithProfiles(20, {}, {
      createdAt: timestamp,
      id: "00000000-0000-0000-0000-000000000002",
    });
    expect(rpc.mock.calls[0][1].p_cursor_created_at).toBe(timestamp);
  });

  it("recovers to the first page when rows change past a stale cursor", async () => {
    rpc.mockResolvedValueOnce({
      data: { ...pageResult, users: [], total: 1205, hasPrevious: false, hasNext: false },
      error: null,
    }).mockResolvedValueOnce({ data: { ...pageResult, users: [{ id: "first" }], hasPrevious: false }, error: null });
    const result = await listUsersWithProfiles(20, {}, {
      createdAt: "2026-01-01T00:00:00.123456Z",
      id: "00000000-0000-0000-0000-000000000002",
    });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_cursor_created_at: null, p_cursor_id: null, p_direction: "next" });
    expect(result.cursorRecovered).toBe(true);
  });

  it.each([
    ["page size", () => listUsersWithProfiles(101)],
    ["search length", () => listUsersWithProfiles(20, { search: "ab" })],
    ["filter enum", () => listUsersWithProfiles(20, { tier: "enterprise" as never })],
    ["cursor", () => listUsersWithProfiles(20, {}, { createdAt: "yesterday", id: "bad-id" })],
    ["previous without cursor", () => listUsersWithProfiles(20, {}, null, "previous")],
  ])("rejects invalid %s before calling the database", async (_label, action) => {
    await expect(action()).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("propagates database failures instead of returning an empty directory", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Query failed" } });
    await expect(listUsersWithProfiles()).rejects.toThrow("Query failed");
  });
});
