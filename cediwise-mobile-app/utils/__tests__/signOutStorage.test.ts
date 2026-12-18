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

  it("removes AI chats and other app keys that lack the @cediwise_ prefix", () => {
    const leftovers = [
      "cediwise_ai_chat_a_session", "cediwise_ai_analysis_a", "cediwise:name_prompt_dismissed:a",
      "cediwise:subscription-tier:v1:a", "@cediwise/home-last-visit:a", "finance_suggestion_dismissals",
      "sme_suggestion_dismissals", "ai-chat-session-storage",
    ];
    for (const discard of [true, false]) {
      expect(planSignOutWipe(leftovers, { userId: "a", discard }).remove).toEqual(leftovers);
    }
  });

  it("leaves public content, payment recovery and other libraries' keys", () => {
    const untouched = [
      "cediwise_global_tax_config:2026-09-01", "cediwise_literacy_published_content_v1",
      "cediwise_confirmed_update_policy_v1:ios", "cediwise:pending-paystack-checkout:v1:a:ref", "theme",
    ];
    expect(planSignOutWipe(untouched, { userId: "a", discard: true }).remove).toEqual([]);
  });

  it("keeps device-only settings and quarantined data only on a forced sign-out", () => {
    const own = ["@cediwise/sms_tracking_v1:a", "@cediwise/sms_live_catchup_v1:a", "@cediwise_corrupt:a:1-2:x"];
    expect(planSignOutWipe(own, { userId: "a", discard: false }).remove).toEqual([]);
    expect(planSignOutWipe(own, { userId: "a", discard: true }).remove).toEqual(own);
  });
});
