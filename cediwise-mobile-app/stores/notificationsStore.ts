import { supabase } from "@/utils/supabase";
import { log } from "@/utils/logger";
import { create } from "zustand";

export type AnnouncementInboxItem = {
  id: string;
  title: string;
  body: string;
  deep_link: string | null;
  sent_at: string | null;
  read: boolean;
  read_at: string | null;
};

type AnnouncementRow = {
  id: string;
  title: string;
  body: string;
  deep_link: string | null;
  sent_at: string | null;
};

type ReadRow = {
  campaign_id: string;
  read_at: string;
};

type AnnouncementInboxState = {
  items: AnnouncementInboxItem[];
  unreadCount: number;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  loadedForUserId: string | null;
  lastFetchedAt: number | null;
  lastError: string | null;
  loadMoreError: string | null;
  broadcastOffset: number;
  groupOffset: number;
  refresh: (userId: string) => Promise<void>;
  loadMore: (userId: string) => Promise<void>;
  markRead: (userId: string, campaignId: string) => Promise<boolean>;
};

const INBOX_PAGE_SIZE = 50;
let refreshEpoch = 0;

export const useAnnouncementInboxStore = create<AnnouncementInboxState>((set, get) => ({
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

  refresh: async (userId: string) => {
    const requestEpoch = ++refreshEpoch;
    if (!supabase || !userId) {
      set({
        items: [], unreadCount: 0, loadedForUserId: null, loading: false,
        loadingMore: false, hasMore: false, lastFetchedAt: null, lastError: null,
        loadMoreError: null,
        broadcastOffset: 0, groupOffset: 0,
      });
      return;
    }
    if (get().loadedForUserId !== userId) {
      set({
        items: [], unreadCount: 0, loadedForUserId: userId, lastFetchedAt: null,
        hasMore: false, lastError: null, loadMoreError: null,
        broadcastOffset: 0, groupOffset: 0,
      });
    }
    set({ loading: true, loadingMore: false, lastError: null, loadMoreError: null });
    try {
      const { data: campaigns, error: campaignError } = await supabase
        .from("announcement_campaigns")
        .select("id,title,body,deep_link,sent_at")
        .in("status", ["sent", "partial", "failed", "unknown"])
        .not("sent_at", "is", null)
        .or(`audience_type.eq.all,and(audience_type.eq.single_user,target_user_id.eq.${userId})`)
        .order("sent_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(0, INBOX_PAGE_SIZE - 1);
      if (campaignError) throw new Error(campaignError.message);

      const { data: groupCampaignsData, error: groupError } = await supabase
        .from("announcement_campaigns")
        .select("id,title,body,deep_link,sent_at,announcement_campaign_recipients!inner(user_id)")
        .in("status", ["sent", "partial", "failed", "unknown"])
        .not("sent_at", "is", null)
        .eq("announcement_campaign_recipients.user_id", userId)
        .eq("announcement_campaign_recipients.is_eligible_for_inbox", true)
        .order("sent_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(0, INBOX_PAGE_SIZE - 1);
      if (groupError) throw new Error(groupError.message);
      const groupCampaigns = (groupCampaignsData ?? []) as AnnouncementRow[];
      const rows = [...new Map(
        [...((campaigns ?? []) as AnnouncementRow[]), ...groupCampaigns].map((row) => [row.id, row]),
      ).values()].sort(compareCampaignRows);

      const { data: reads, error: readError } = rows.length
        ? await supabase
          .from("user_announcement_reads")
          .select("campaign_id,read_at")
          .eq("user_id", userId)
          .in("campaign_id", rows.map((row) => row.id))
        : { data: [], error: null };
      if (readError) throw new Error(readError.message);
      if (requestEpoch !== refreshEpoch) return;

      const readMap = new Map<string, string>(
        (reads as ReadRow[] | null)?.map((row) => [row.campaign_id, row.read_at]) ?? [],
      );
      const items = mapInboxRows(rows, readMap);

      set({
        items,
        unreadCount: items.filter((item) => !item.read).length,
        loadedForUserId: userId,
        lastFetchedAt: Date.now(),
        loading: false,
        loadingMore: false,
        lastError: null,
        loadMoreError: null,
        hasMore: (campaigns?.length ?? 0) >= INBOX_PAGE_SIZE || groupCampaigns.length >= INBOX_PAGE_SIZE,
        broadcastOffset: campaigns?.length ?? 0,
        groupOffset: groupCampaigns.length,
      });
    } catch (error) {
      if (requestEpoch !== refreshEpoch) return;
      const message = error instanceof Error ? error.message : "Failed to load updates";
      log.warn("announcement inbox refresh", message);
      set({ loading: false, loadingMore: false, lastError: message });
    }
  },

  loadMore: async (userId: string) => {
    const current = get();
    if (
      !supabase || !userId || current.loadedForUserId !== userId ||
      !current.hasMore || current.loadingMore
    ) return;
    const requestEpoch = refreshEpoch;
    const broadcastOffset = current.broadcastOffset;
    const groupOffset = current.groupOffset;
    set({ loadingMore: true, loadMoreError: null });
    try {
      const { data: campaigns, error: campaignError } = await supabase
        .from("announcement_campaigns")
        .select("id,title,body,deep_link,sent_at")
        .in("status", ["sent", "partial", "failed", "unknown"])
        .not("sent_at", "is", null)
        .or(`audience_type.eq.all,and(audience_type.eq.single_user,target_user_id.eq.${userId})`)
        .order("sent_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(broadcastOffset, broadcastOffset + INBOX_PAGE_SIZE - 1);
      if (campaignError) throw new Error(campaignError.message);

      const { data: groupCampaignsData, error: groupError } = await supabase
        .from("announcement_campaigns")
        .select("id,title,body,deep_link,sent_at,announcement_campaign_recipients!inner(user_id)")
        .in("status", ["sent", "partial", "failed", "unknown"])
        .not("sent_at", "is", null)
        .eq("announcement_campaign_recipients.user_id", userId)
        .eq("announcement_campaign_recipients.is_eligible_for_inbox", true)
        .order("sent_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(groupOffset, groupOffset + INBOX_PAGE_SIZE - 1);
      if (groupError) throw new Error(groupError.message);
      const groupCampaigns = (groupCampaignsData ?? []) as AnnouncementRow[];
      const rows = [...new Map(
        [...((campaigns ?? []) as AnnouncementRow[]), ...groupCampaigns].map((row) => [row.id, row]),
      ).values()];

      const { data: reads, error: readError } = rows.length
        ? await supabase
          .from("user_announcement_reads")
          .select("campaign_id,read_at")
          .eq("user_id", userId)
          .in("campaign_id", rows.map((row) => row.id))
        : { data: [], error: null };
      if (readError) throw new Error(readError.message);
      if (requestEpoch !== refreshEpoch) return;

      const readMap = new Map<string, string>(
        (reads as ReadRow[] | null)?.map((row) => [row.campaign_id, row.read_at]) ?? [],
      );
      const olderItems = mapInboxRows(rows, readMap);
      const mergedItems = [...new Map(
        [...get().items, ...olderItems].map((item) => [item.id, item]),
      ).values()].sort(compareInboxItems);

      set({
        items: mergedItems,
        unreadCount: mergedItems.filter((item) => !item.read).length,
        loadingMore: false,
        lastFetchedAt: Date.now(),
        loadMoreError: null,
        hasMore: (campaigns?.length ?? 0) >= INBOX_PAGE_SIZE || groupCampaigns.length >= INBOX_PAGE_SIZE,
        broadcastOffset: broadcastOffset + (campaigns?.length ?? 0),
        groupOffset: groupOffset + groupCampaigns.length,
      });
    } catch (error) {
      if (requestEpoch !== refreshEpoch) return;
      const message = error instanceof Error ? error.message : "Failed to load more updates";
      log.warn("announcement inbox load more", message);
      set({ loadingMore: false, loadMoreError: message });
    }
  },

  markRead: async (userId: string, campaignId: string) => {
    if (!supabase || !userId) return false;
    const readAt = new Date().toISOString();
    try {
      const { error } = await supabase.from("user_announcement_reads").upsert(
        {
          user_id: userId,
          campaign_id: campaignId,
          read_at: readAt,
        },
        { onConflict: "user_id,campaign_id" },
      );
      if (error) throw new Error(error.message);
    } catch (error) {
      log.warn("markRead announcement", error instanceof Error ? error.message : "unknown error");
      return false;
    }
    set((state) => {
      const item = state.items.find((entry) => entry.id === campaignId);
      if (!item || item.read) return state;
      const items = state.items.map((entry) => entry.id === campaignId
        ? { ...entry, read: true, read_at: readAt }
        : entry);
      return { items, unreadCount: Math.max(0, state.unreadCount - 1) };
    });
    return true;
  },
}));

function mapInboxRows(
  rows: AnnouncementRow[],
  readMap: Map<string, string>,
): AnnouncementInboxItem[] {
  return rows.map((row) => {
    const readAt = readMap.get(row.id) ?? null;
    return {
      id: row.id,
      title: row.title,
      body: row.body,
      deep_link: row.deep_link,
      sent_at: row.sent_at,
      read: readAt != null,
      read_at: readAt,
    };
  });
}

function compareCampaignRows(left: AnnouncementRow, right: AnnouncementRow) {
  return (right.sent_at ?? "").localeCompare(left.sent_at ?? "") || right.id.localeCompare(left.id);
}

function compareInboxItems(left: AnnouncementInboxItem, right: AnnouncementInboxItem) {
  return (right.sent_at ?? "").localeCompare(left.sent_at ?? "") || right.id.localeCompare(left.id);
}
