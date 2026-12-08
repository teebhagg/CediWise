import {
  getBillingDowngradeErrorCode,
  getBillingDowngradeErrorMessage,
  isBillingProviderHandoffCode,
  openPaystackManageLink,
} from "../billingDowngradeErrors";

describe("billing downgrade errors", () => {
  it.each([
    "provider_cancellation_required",
    "provider_plan_change_requires_provider_update",
  ])("reads %s from the Supabase Functions error response and enables the provider handoff", async (code) => {
    const error = {
      context: new Response(JSON.stringify({ error: code }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    };

    const actual = await getBillingDowngradeErrorCode({ data: null, error });

    expect(actual).toBe(code);
    expect(isBillingProviderHandoffCode(actual)).toBe(true);
  });

  it("keeps compatibility with a successful response payload", async () => {
    await expect(getBillingDowngradeErrorCode({
      data: { error: "provider_cancellation_required" },
      error: null,
    })).resolves.toBe("provider_cancellation_required");
  });

  it.each([
    null,
    { context: "not a response" },
    { context: new Response("not json", { status: 409 }) },
    { context: new Response(JSON.stringify({ message: "missing code" }), { status: 409 }) },
  ])("fails closed for malformed response context: %p", async (error) => {
    const code = await getBillingDowngradeErrorCode({ data: null, error });
    expect(code).toBeNull();
    expect(isBillingProviderHandoffCode(code)).toBe(false);
  });

  it("maps known server codes to plain-language guidance and hides unknown codes", () => {
    expect(getBillingDowngradeErrorMessage("subscription_not_active")).toMatch(/Refresh/);
    expect(getBillingDowngradeErrorMessage("some_internal_code")).not.toContain("some_internal_code");
    for (const inheritedKey of ["constructor", "toString", "__proto__"]) {
      expect(typeof getBillingDowngradeErrorMessage(inheritedKey)).toBe("string");
      expect(getBillingDowngradeErrorMessage(inheritedKey)).not.toBe(inheritedKey);
    }
  });

  it.each([
    "method_not_allowed",
    "unauthorized",
    "server_misconfigured",
    "invalid_target_tier",
    "invalid_action",
    "card_reactivation_requires_provider_confirmation",
    "cancellation_not_scheduled",
    "subscription_read_failed",
    "subscription_not_found",
    "subscription_not_active",
    "provider_cancellation_required",
    "provider_plan_change_requires_provider_update",
    "provider_subscription_unavailable",
    "provider_manage_link_unavailable",
    "provider_state_unverified",
    "verified_provider_binding_required",
    "provider_binding_read_failed",
    "subscription_tier_invalid",
    "target_is_not_a_downgrade",
    "billing_end_date_unavailable",
    "downgrade_schedule_failed",
    "subscription_changed_retry",
  ])("maps server response %s without showing its internal code", (code) => {
    const message = getBillingDowngradeErrorMessage(code);
    expect(message).toBeTruthy();
    expect(message).not.toContain(code);
  });

  it("opens a validated Paystack management URL", async () => {
    const openUrl = jest.fn().mockResolvedValue(undefined);
    const result = await openPaystackManageLink(
      async () => ({ data: { url: "https://paystack.com/manage/sub_123" }, error: null }),
      openUrl,
    );

    expect(result).toBe(true);
    expect(openUrl).toHaveBeenCalledWith("https://paystack.com/manage/sub_123");
  });

  it.each([
    "http://paystack.com/manage",
    "https://paystack.example/manage",
    "https://paystack.com:444/manage",
    "https://user:secret@paystack.com/manage",
  ])("rejects unsafe Paystack management URL %s", async (url) => {
    const openUrl = jest.fn();
    const result = await openPaystackManageLink(
      async () => ({ data: { url }, error: null }),
      openUrl,
    );

    expect(result).toBe(false);
    expect(openUrl).not.toHaveBeenCalled();
  });

  it("contains a native URL launch error without returning its message", async () => {
    const openUrl = jest.fn().mockRejectedValue(new Error("Unable to open https://paystack.com/manage/secret-token"));
    const result = await openPaystackManageLink(
      async () => ({ data: { url: "https://paystack.com/manage/secret-token" }, error: null }),
      openUrl,
    );

    expect(result).toBe(false);
  });

  it("does not open a URL when the manage-link function fails", async () => {
    const openUrl = jest.fn();
    const result = await openPaystackManageLink(
      async () => ({ data: { url: "https://paystack.com/manage/sub_123" }, error: new Error("provider failure") }),
      openUrl,
    );

    expect(result).toBe(false);
    expect(openUrl).not.toHaveBeenCalled();
  });
});
