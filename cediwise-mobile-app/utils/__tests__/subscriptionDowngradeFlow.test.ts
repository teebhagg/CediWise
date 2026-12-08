import { runSubscriptionDowngrade } from "../subscriptionDowngradeFlow";

describe("subscription downgrade flow", () => {
  it.each([
    "provider_cancellation_required",
    "provider_plan_change_requires_provider_update",
  ])("opens Paystack for %s returned in a non-2xx response", async (code) => {
    const invoke = jest.fn()
      .mockResolvedValueOnce({
        data: null,
        error: { context: new Response(JSON.stringify({ error: code }), { status: 409 }) },
      })
      .mockResolvedValueOnce({ data: { url: "https://paystack.com/manage/token" }, error: null });
    const openUrl = jest.fn().mockResolvedValue(undefined);

    const result = await runSubscriptionDowngrade({ invoke, openUrl, targetTier: "free" });

    expect(result).toEqual({ kind: "provider_opened", providerCode: code });
    expect(invoke).toHaveBeenNthCalledWith(1, "billing-schedule-downgrade", {
      body: { target_tier: "free", action: "schedule" },
    });
    expect(invoke).toHaveBeenNthCalledWith(2, "billing-paystack-manage-link", { body: {} });
    expect(openUrl).toHaveBeenCalledWith("https://paystack.com/manage/token");
  });

  it("keeps a successful Mobile Money schedule in-app", async () => {
    const invoke = jest.fn().mockResolvedValue({
      data: { ok: true, effective_at: "2026-12-31T00:00:00.000Z" },
      error: null,
    });
    const openUrl = jest.fn();

    const result = await runSubscriptionDowngrade({ invoke, openUrl, targetTier: "free" });

    expect(result).toEqual({ kind: "scheduled", effectiveAt: "2026-12-31T00:00:00.000Z" });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(openUrl).not.toHaveBeenCalled();
  });

  it("keeps a Mobile Money plan when a scheduled cancellation is undone", async () => {
    const invoke = jest.fn().mockResolvedValue({
      data: { ok: true, action: "kept_plan", effective_at: "2026-12-31T00:00:00.000Z" },
      error: null,
    });
    const openUrl = jest.fn();

    const result = await runSubscriptionDowngrade({
      invoke,
      openUrl,
      targetTier: "free",
      action: "keep_plan",
    });

    expect(result).toEqual({ kind: "scheduled", effectiveAt: "2026-12-31T00:00:00.000Z" });
    expect(invoke).toHaveBeenCalledWith("billing-schedule-downgrade", {
      body: { target_tier: "free", action: "keep_plan" },
    });
    expect(openUrl).not.toHaveBeenCalled();
  });

  it("does not treat malformed error responses as a provider handoff", async () => {
    const invoke = jest.fn().mockResolvedValue({
      data: null,
      error: { context: new Response("not json", { status: 409 }) },
    });
    const openUrl = jest.fn();

    const result = await runSubscriptionDowngrade({ invoke, openUrl, targetTier: "free" });

    expect(result).toEqual({ kind: "error", code: null });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(openUrl).not.toHaveBeenCalled();
  });

  it("returns a safe error when Paystack cannot be opened", async () => {
    const invoke = jest.fn()
      .mockResolvedValueOnce({
        data: null,
        error: { context: new Response(JSON.stringify({ error: "provider_cancellation_required" }), { status: 409 }) },
      })
      .mockResolvedValueOnce({ data: { url: "https://paystack.com/manage/token" }, error: null });
    const openUrl = jest.fn().mockRejectedValue(new Error("private management URL"));

    const result = await runSubscriptionDowngrade({ invoke, openUrl, targetTier: "free" });

    expect(result).toEqual({ kind: "error", code: "provider_manage_link_unavailable" });
  });
});
