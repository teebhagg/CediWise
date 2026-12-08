import {
  getBillingDowngradeErrorCode,
  isBillingProviderHandoffCode,
  openPaystackManageLink,
} from "./billingDowngradeErrors";

type FunctionResponse = { data: unknown; error: unknown };
type FunctionInvoker = (
  name: string,
  options: { body: Record<string, unknown> },
) => Promise<FunctionResponse>;

export type SubscriptionDowngradeResult =
  | { kind: "scheduled"; effectiveAt: string }
  | { kind: "provider_opened"; providerCode: string }
  | { kind: "error"; code: string | null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function runSubscriptionDowngrade(input: {
  invoke: FunctionInvoker;
  openUrl: (url: string) => Promise<void>;
  targetTier: "budget" | "free";
  action?: "schedule" | "keep_plan";
}): Promise<SubscriptionDowngradeResult> {
  try {
    const response = await input.invoke("billing-schedule-downgrade", {
      body: { target_tier: input.targetTier, action: input.action ?? "schedule" },
    });
    const code = await getBillingDowngradeErrorCode(response);

    if (code !== null && isBillingProviderHandoffCode(code) && input.action !== "keep_plan") {
      const opened = await openPaystackManageLink(
        () => input.invoke("billing-paystack-manage-link", { body: {} }),
        input.openUrl,
      );
      return opened
        ? { kind: "provider_opened", providerCode: code }
        : { kind: "error", code: "provider_manage_link_unavailable" };
    }

    const data = response.data;
    if (
      response.error ||
      !isRecord(data) ||
      data.ok !== true ||
      typeof data.effective_at !== "string" ||
      !Number.isFinite(Date.parse(data.effective_at))
    ) {
      return { kind: "error", code };
    }

    return { kind: "scheduled", effectiveAt: data.effective_at };
  } catch {
    return { kind: "error", code: null };
  }
}
