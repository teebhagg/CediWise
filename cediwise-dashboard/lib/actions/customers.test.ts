import { beforeEach, describe, expect, it, vi } from "vitest";

const { listUsersWithProfiles } = vi.hoisted(() => ({ listUsersWithProfiles: vi.fn() }));
vi.mock("./users", () => ({ listUsersWithProfiles }));
vi.mock("@/lib/actions/users", () => ({ listUsersWithProfiles }));

import { findCustomers } from "./customers";

describe("findCustomers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("waits for three characters", async () => {
    await expect(findCustomers(" am ")).resolves.toEqual([]);
    expect(listUsersWithProfiles).not.toHaveBeenCalled();
  });

  it("returns contact details without income, and no email for phone accounts", async () => {
    listUsersWithProfiles.mockResolvedValue({
      users: [
        { id: "1", name: "Ama", email: "ama@example.test", phone: null, profile: { stableSalary: 5000 }, subscription: { tier: "sme" } },
        { id: "2", name: null, email: "233240000000@cediwise.phone", phone: "233240000000", profile: null, subscription: null },
      ],
    });
    await expect(findCustomers("ama")).resolves.toEqual([
      { id: "1", name: "Ama", contact: "ama@example.test", email: "ama@example.test", phone: null, plan: "sme" },
      { id: "2", name: null, contact: "233240000000", email: null, phone: "233240000000", plan: "free" },
    ]);
  });
});
