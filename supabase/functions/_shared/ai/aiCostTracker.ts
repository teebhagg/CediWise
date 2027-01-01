import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { AI_CONSENT_POLICY_VERSION, AI_MONTHLY_COST_CAP_USD } from "./aiPolicy.ts";

const GROQ_PRICES_USD_PER_MILLION: Record<string, { input: number; output: number }> = {
  // Current public, uncached prices verified against Groq model pages on 2026-12-11.
  "openai/gpt-oss-20b": { input: 0.17, output: 0.36 },
  "openai/gpt-oss-120b": { input: 0.33, output: 0.71 },
};

export function estimateGroqCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const rates = GROQ_PRICES_USD_PER_MILLION[model];
  if (!rates) throw new Error("Unsupported Groq model for cost accounting");
  return (Math.max(0, inputTokens) * rates.input + Math.max(0, outputTokens) * rates.output) / 1_000_000;
}

export function estimateMaximumGroqCostUsd(
  inputCharacters: number,
  maxOutputTokens: number,
  models: string[],
): number {
  // Reserve at two tokens per UTF-16 character to avoid under-budgeting unusual text.
  const inputTokens = Math.ceil(Math.max(0, inputCharacters) * 2);
  const uniqueModels = [...new Set(models)];
  if (uniqueModels.length === 0) throw new Error("At least one Groq model is required for cost reservation");
  // A failed primary request may be followed by a billed fallback attempt.
  return uniqueModels.reduce(
    (total, model) => total + estimateGroqCostUsd(model, inputTokens, maxOutputTokens),
    0,
  );
}

/** Refused before the model runs (bad key, too large, rate limit), so nothing is billed. A 400 can follow a failed generation. */
export const wasNotBilled = (status: number) => [401, 403, 404, 413, 429].includes(status);

/** Used only when the provider reports no usage. Chats measure about 3.6 characters per token. */
export const estimateTokens = (characters: number) => Math.ceil(Math.max(0, characters) / 3);

/**
 * Include a conservative allowance for a failed primary request when a fallback
 * model succeeded. The provider may have processed the first request even when
 * it returned an error or the transport failed.
 */
export function estimateGroqCostWithFallbackAllowance(
  primaryModel: string,
  resultModel: string,
  inputTokens: number,
  outputTokens: number,
  promptCharacters: number,
  maxOutputTokens: number,
  primaryNotBilled = false,
): number {
  const resultCost = estimateGroqCostUsd(resultModel, inputTokens, outputTokens);
  if (resultModel === primaryModel || primaryNotBilled) return resultCost;
  return resultCost + estimateMaximumGroqCostUsd(promptCharacters, maxOutputTokens, [primaryModel]);
}

export async function reserveAICost(
  supabase: SupabaseClient,
  userId: string,
  requestId: string,
  estimatedUsd: number,
  monthlyCapUsd: number = AI_MONTHLY_COST_CAP_USD,
  now = new Date(),
): Promise<{ allowed: boolean; unavailable: boolean; usedUsd: number }> {
  const usageMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString().slice(0, 10);
  const { data, error } = await supabase.rpc("reserve_ai_cost_budget", {
    p_user_id: userId,
    p_policy_version: AI_CONSENT_POLICY_VERSION,
    p_request_id: requestId,
    p_usage_month: usageMonth,
    p_reserved_usd: estimatedUsd,
    p_monthly_cap_usd: monthlyCapUsd,
  });
  if (error || !Array.isArray(data) || !data[0]) {
    return { allowed: false, unavailable: true, usedUsd: 0 };
  }
  return {
    allowed: data[0].allowed === true,
    unavailable: false,
    usedUsd: Number(data[0].used_usd) || 0,
  };
}

export async function settleAICost(
  supabase: SupabaseClient,
  args: {
    requestId: string;
    endpoint: string;
    model: string;
    inputTokens: number | null;
    outputTokens: number | null;
    costUsd: number;
    responseTimeMs: number;
    status?: "success" | "error";
  },
): Promise<void> {
  const { data, error } = await supabase.rpc("complete_ai_cost_reservation", {
    p_request_id: args.requestId,
    p_endpoint: args.endpoint,
    p_model: args.model,
    p_input_tokens: args.inputTokens,
    p_output_tokens: args.outputTokens,
    p_actual_usd: args.costUsd,
    p_response_time_ms: args.responseTimeMs,
    p_status: args.status ?? "success",
  });
  if (error) throw error;
  if (data !== true) throw new Error("AI cost reservation was not settled");
}

export async function releaseAICost(supabase: SupabaseClient, requestId: string): Promise<void> {
  const { error } = await supabase.rpc("release_ai_cost_reservation", { p_request_id: requestId });
  if (error) throw error;
}
