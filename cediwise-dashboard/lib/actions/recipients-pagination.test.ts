import { beforeEach, describe, expect, it, vi } from "vitest";

const { listUsers } = vi.hoisted(() => ({ listUsers: vi.fn() }));

vi.mock("@/lib/auth", () => ({ isAdmin: async () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "admin" } } }) } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ auth: { admin: { listUsers } } }),
}));

import { buildRecipientsFromUserIds as emailRecipients } from "./emails";
import { buildRecipientsFromUserIds as smsRecipients } from "./sms";

const filler = Array.from({ length: 1000 }, (_, i) => ({ id: `filler-${i}` }));
const late = { id: "late", email: "late@example.invalid", phone: "233241234567" };

describe.each([
  ["email", emailRecipients],
  ["SMS", smsRecipients],
])("%s recipients", (_name, build) => {
  beforeEach(() => {
    listUsers.mockReset();
    listUsers.mockImplementation(async ({ page = 1 }) => ({
      data: { users: page === 1 ? filler : [late] },
      error: null,
    }));
  });

  it("finds users beyond the first 1000", async () => {
    const { recipients, skipped } = await build(["late"]);
    expect(skipped).toEqual([]);
    expect(recipients).toHaveLength(1);
  });
});
