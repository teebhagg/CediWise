import { describe, expect, it } from "vitest";
import { createFakeAdmin } from "@/lib/test-utils/fake-admin";
import { listCustomerTimeline } from "./customer-timeline";

const texts = (count: number) => Array.from({ length: count }, (_, index) => ({
  id: `sms-${index}`, user_id: "u1", delivery_status: "sent", created_at: new Date(index * 1000).toISOString(), sms_campaigns: { message: "Hi" },
}));

describe("customer history", () => {
  it.each([[50, false], [51, true]])("shows at most 50 of %i entries and says whether there are more", async (count, hasMore) => {
    const admin = createFakeAdmin({ sms_recipients: texts(count) });
    const timeline = await listCustomerTimeline(admin as never, { userId: "u1", email: null });
    expect(timeline.items).toHaveLength(50);
    expect(timeline.hasMore).toBe(hasMore);
  });
});
