import { planSignOutWipe } from "../signOutStorage";

const keys = [
  "@cediwise_budget_state:a", "@cediwise_shared_outbox:a", "@cediwise_budget_queue:a",
  "@cediwise_sme_queue:a", "@cediwise_sme_state:a", "@cediwise_expense_batch_drafts:a",
  "@cediwise_shared_outbox:b", "@cediwise_sme_state:b", "theme",
];

describe("what sign-out removes from the phone", () => {
  it("keeps the account's unsynced data on a forced sign-out", () => {
    const plan = planSignOutWipe(keys, { userId: "a", discard: false });
    expect(plan.remove).toEqual([
      "@cediwise_budget_state:a",
      "@cediwise_shared_outbox:b",
      "@cediwise_sme_state:b",
    ]);
    expect(plan.remove).not.toContain("@cediwise_sme_state:a");
    expect(plan.mark).toBe("@cediwise_kept_unsynced:a");
  });

  it("still keeps it when the wipe runs again after the identity is gone", () => {
    const plan = planSignOutWipe([...keys, "@cediwise_kept_unsynced:a"], { userId: null, discard: false });
    expect(plan.remove).not.toContain("@cediwise_shared_outbox:a");
    expect(plan.remove).not.toContain("@cediwise_kept_unsynced:a");
    expect(plan.mark).toBeNull();
  });

  it("deletes it when that user chooses to sign out, but not another user's kept data", () => {
    const stored = [...keys, "@cediwise_kept_unsynced:a", "@cediwise_kept_unsynced:b"];
    const plan = planSignOutWipe(stored, { userId: "a", discard: true });
    expect(plan.remove).toContain("@cediwise_shared_outbox:a");
    expect(plan.remove).toContain("@cediwise_sme_state:a");
    expect(plan.remove).toContain("@cediwise_kept_unsynced:a");
    expect(plan.remove).not.toContain("@cediwise_shared_outbox:b");
    expect(plan.remove).not.toContain("@cediwise_sme_state:b");
  });
});
