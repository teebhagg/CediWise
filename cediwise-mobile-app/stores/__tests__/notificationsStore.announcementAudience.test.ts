const mockSupabase = { from: jest.fn() };
const mockWarn = jest.fn();

jest.mock("@/utils/supabase", () => ({ supabase: mockSupabase }));
jest.mock("@/utils/logger", () => ({ log: { warn: mockWarn } }));

import { useAnnouncementInboxStore } from "../notificationsStore";

function makeQuery(data: unknown, error: { message: string } | null = null) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "not", "or", "order", "limit", "range", "in", "upsert"]) {
    builder[method] = jest.fn(() => builder);
  }
  builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
    Promise.resolve({ data, error }).then(resolve, reject);
  return builder;
}

describe("announcement inbox audience", () => {
  beforeEach(() => {
    mockSupabase.from.mockReset();
    mockWarn.mockReset();
    useAnnouncementInboxStore.setState({
      items: [],
      unreadCount: 0,
      loading: false,
      loadingMore: false,
      hasMore: false,
      loadedForUserId: null,
      lastFetchedAt: null,
      lastError: null,
      loadMoreError: null,
      broadcastOffset: 0,
      groupOffset: 0,
    });
  });

  it("merges broadcasts, legacy single-user campaigns, and campaigns in the user's group snapshot", async () => {
    const broadcast = {
      id: "all-1", title: "All", body: "Broadcast", deep_link: null,
      sent_at: "2026-10-29T10:00:00.000Z",
    };
    const single = {
      id: "single-1", title: "Single", body: "Legacy target", deep_link: null,
      sent_at: "2026-10-29T09:00:00.000Z",
    };
    const group = {
      id: "group-1", title: "Group", body: "Selected audience", deep_link: "/notifications/inbox",
      sent_at: "2026-10-29T11:00:00.000Z",
    };
    const queries: Record<string, unknown>[] = [];
    const readQueries: Record<string, unknown>[] = [];
    mockSupabase.from.mockImplementation((table: string) => {
      if (table === "announcement_campaigns") {
        const builder = makeQuery(queries.length === 0 ? [broadcast, single] : [group]);
        queries.push(builder as Record<string, unknown>);
        return builder;
      }
      if (table === "user_announcement_reads") {
        const readQuery = makeQuery([{ campaign_id: "group-1", read_at: "2026-10-29T11:05:00.000Z" }]);
        readQueries.push(readQuery);
        return readQuery;
      }
      throw new Error(`Unexpected table ${table}`);
    });

    await useAnnouncementInboxStore.getState().refresh("user-a");

    const state = useAnnouncementInboxStore.getState();
    expect(state.items.map((item) => item.id)).toEqual(["group-1", "all-1", "single-1"]);
    expect(state.items[0]).toMatchObject({ read: true, read_at: "2026-10-29T11:05:00.000Z" });
    expect(state.unreadCount).toBe(2);
    expect(state.loadedForUserId).toBe("user-a");
    expect((queries[1].eq as jest.Mock)).toHaveBeenCalledWith("announcement_campaign_recipients.user_id", "user-a");
    expect((queries[1].eq as jest.Mock)).toHaveBeenCalledWith("announcement_campaign_recipients.is_eligible_for_inbox", true);
    expect(readQueries[0].in).toHaveBeenCalledWith("campaign_id", ["group-1", "all-1", "single-1"]);
  });

  it("clears the previous account's inbox before a new account fetch can fail", async () => {
    useAnnouncementInboxStore.setState({
      items: [{ id: "private-old", title: "Old", body: "Old account", deep_link: null, sent_at: null, read: false, read_at: null }],
      unreadCount: 1,
      loadedForUserId: "user-old",
    });
    mockSupabase.from.mockImplementation(() => makeQuery(null, { message: "offline" }));

    await useAnnouncementInboxStore.getState().refresh("user-new");

    const state = useAnnouncementInboxStore.getState();
    expect(state.items).toEqual([]);
    expect(state.unreadCount).toBe(0);
    expect(state.loadedForUserId).toBe("user-new");
    expect(state.lastError).toBe("offline");
  });

  it("clears inbox data when there is no authenticated user", async () => {
    useAnnouncementInboxStore.setState({
      items: [{ id: "private-old", title: "Old", body: "Old account", deep_link: null, sent_at: null, read: false, read_at: null }],
      unreadCount: 1,
      loadedForUserId: "user-old",
    });

    await useAnnouncementInboxStore.getState().refresh("");

    expect(useAnnouncementInboxStore.getState()).toMatchObject({
      items: [], unreadCount: 0, loadedForUserId: null, loading: false,
    });
  });

  it("records a successful empty fetch separately from a failed first load", async () => {
    mockSupabase.from.mockImplementation((table: string) => {
      if (table === "announcement_campaigns") return makeQuery([]);
      if (table === "user_announcement_reads") return makeQuery([]);
      throw new Error(`Unexpected table ${table}`);
    });

    await useAnnouncementInboxStore.getState().refresh("user-a");

    expect(useAnnouncementInboxStore.getState()).toMatchObject({
      items: [],
      lastError: null,
      loadedForUserId: "user-a",
      loading: false,
    });
    expect(useAnnouncementInboxStore.getState().lastFetchedAt).not.toBeNull();
  });

  it("loads older mixed campaign pages beyond the initial 50 inbox entries", async () => {
    const firstPage = Array.from({ length: 50 }, (_, index) => ({
      id: `campaign-${String(index).padStart(2, "0")}`,
      title: `Update ${index}`,
      body: "Broadcast",
      deep_link: null,
      sent_at: new Date(Date.UTC(2026, 9, 29, 12, 0, 0) - index * 60_000).toISOString(),
    }));
    const olderCampaign = {
      id: "campaign-50",
      title: "Older update",
      body: "Still available",
      deep_link: null,
      sent_at: "2026-10-28T00:00:00.000Z",
    };
    let campaignRequest = 0;
    mockSupabase.from.mockImplementation((table: string) => {
      if (table === "announcement_campaigns") {
        campaignRequest += 1;
        const data = campaignRequest === 1
          ? firstPage
          : campaignRequest === 2
            ? []
            : campaignRequest === 3
              ? [olderCampaign]
              : [];
        return makeQuery(data);
      }
      if (table === "user_announcement_reads") return makeQuery([]);
      throw new Error(`Unexpected table ${table}`);
    });

    await useAnnouncementInboxStore.getState().refresh("user-a");
    expect(useAnnouncementInboxStore.getState().items).toHaveLength(50);
    expect(useAnnouncementInboxStore.getState().hasMore).toBe(true);

    await useAnnouncementInboxStore.getState().loadMore("user-a");

    const state = useAnnouncementInboxStore.getState();
    expect(state.items).toHaveLength(51);
    expect(state.items.at(-1)?.id).toBe("campaign-50");
    expect(state.hasMore).toBe(false);
  });

  it("retries a failed older page at the same offsets without replacing refresh errors", async () => {
    const firstPage = Array.from({ length: 50 }, (_, index) => ({
      id: `campaign-${String(index).padStart(2, "0")}`,
      title: `Update ${index}`,
      body: "Broadcast",
      deep_link: null,
      sent_at: new Date(Date.UTC(2026, 9, 29, 12, 0, 0) - index * 60_000).toISOString(),
    }));
    const olderCampaign = {
      id: "campaign-50", title: "Older update", body: "Still available", deep_link: null,
      sent_at: "2026-10-28T00:00:00.000Z",
    };
    let campaignRequest = 0;
    const broadcastQueries: Record<string, unknown>[] = [];
    mockSupabase.from.mockImplementation((table: string) => {
      if (table === "announcement_campaigns") {
        campaignRequest += 1;
        if (campaignRequest === 1) {
          const query = makeQuery(firstPage);
          broadcastQueries.push(query);
          return query;
        }
        if (campaignRequest === 2) return makeQuery([]);
        if (campaignRequest === 3) return makeQuery(null, { message: "older page offline" });
        if (campaignRequest === 4) {
          const query = makeQuery([olderCampaign]);
          broadcastQueries.push(query);
          return query;
        }
        return makeQuery([]);
      }
      if (table === "user_announcement_reads") return makeQuery([]);
      throw new Error(`Unexpected table ${table}`);
    });

    await useAnnouncementInboxStore.getState().refresh("user-a");
    await useAnnouncementInboxStore.getState().loadMore("user-a");

    expect(useAnnouncementInboxStore.getState()).toMatchObject({
      lastError: null,
      loadMoreError: "older page offline",
      broadcastOffset: 50,
      groupOffset: 0,
      hasMore: true,
    });

    await useAnnouncementInboxStore.getState().loadMore("user-a");

    expect(broadcastQueries.map((query) => (query.range as jest.Mock).mock.calls[0])).toEqual([
      [0, 49],
      [50, 99],
    ]);
    expect(useAnnouncementInboxStore.getState()).toMatchObject({
      items: expect.arrayContaining([expect.objectContaining({ id: "campaign-50" })]),
      lastError: null,
      loadMoreError: null,
      broadcastOffset: 51,
      hasMore: false,
    });
  });

  it("reports a failed read receipt so the screen can offer retry feedback", async () => {
    mockSupabase.from.mockImplementation((table: string) => {
      if (table === "user_announcement_reads") return makeQuery(null, { message: "offline" });
      throw new Error(`Unexpected table ${table}`);
    });

    await expect(useAnnouncementInboxStore.getState().markRead("user-a", "campaign-1"))
      .resolves.toBe(false);
    expect(mockWarn).toHaveBeenCalledWith("markRead announcement", "offline");
  });

  it("handles a rejected read receipt request without leaving an unhandled screen error", async () => {
    mockSupabase.from.mockImplementation(() => {
      throw new Error("network disconnected");
    });

    await expect(useAnnouncementInboxStore.getState().markRead("user-a", "campaign-1"))
      .resolves.toBe(false);
    expect(mockWarn).toHaveBeenCalledWith("markRead announcement", "network disconnected");
  });
});
