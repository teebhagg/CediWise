import {
  AI_CONSENT_POLICY_VERSION,
  AI_MONTHLY_COST_CAP_USD,
  isWithinPushQuietHours,
  localCalendarDate,
} from "./aiPolicy.ts";
import { estimateGroqCostUsd, estimateGroqCostWithFallbackAllowance, estimateMaximumGroqCostUsd, estimateTokens, wasNotBilled } from "./aiCostTracker.ts";

Deno.test("AI policy has the approved current version and monthly ceiling", () => {
  if (AI_CONSENT_POLICY_VERSION !== "2026-12-17-v1" || AI_MONTHLY_COST_CAP_USD !== 0.1) {
    throw new Error("Unexpected AI policy constants");
  }
});

Deno.test("push quiet hours use the user's timezone and safe fallback", () => {
  const atNight = new Date("2026-12-11T22:00:00.000Z");
  const midday = new Date("2026-12-11T12:00:00.000Z");
  if (!isWithinPushQuietHours(atNight, "Africa/Accra")) throw new Error("Expected night quiet hours");
  if (isWithinPushQuietHours(midday, "Africa/Accra")) throw new Error("Expected daytime delivery window");
  if (!isWithinPushQuietHours(atNight, "not/a-timezone")) throw new Error("Expected invalid timezone fallback");
});

Deno.test("local calendar date remains stable in Africa/Accra", () => {
  const justBeforeUtcMidnight = new Date("2026-12-11T23:30:00.000Z");
  if (localCalendarDate(justBeforeUtcMidnight, "Africa/Accra") !== "2026-12-11") {
    throw new Error("Unexpected Africa/Accra date");
  }
});

Deno.test("Groq pricing uses the selected model and reserves a conservative maximum", () => {
  const cost = estimateGroqCostUsd("openai/gpt-oss-20b", 1_000_000, 1_000_000);
  if (Math.abs(cost - 0.53) > 0.000001) throw new Error(`Unexpected model cost: ${cost}`);
  const reserved = estimateMaximumGroqCostUsd(3_000, 1_000, ["openai/gpt-oss-20b", "openai/gpt-oss-120b"]);
  if (Math.abs(reserved - 0.00407) > 0.000001) throw new Error(`Unexpected reserved cost: ${reserved}`);
});

Deno.test("unsupported models fail closed instead of using a stale rate", () => {
  let failed = false;
  try {
    estimateGroqCostUsd("unknown/model", 1, 1);
  } catch {
    failed = true;
  }
  if (!failed) throw new Error("Unknown model must not be costed with a guessed rate");
});

Deno.test("fallback settlement reserves the ambiguous primary attempt cost", () => {
  const primaryWorstCase = estimateMaximumGroqCostUsd(3_000, 1_000, ["openai/gpt-oss-20b"]);
  const fallbackActual = estimateGroqCostUsd("openai/gpt-oss-120b", 5_000, 500);
  const cost = estimateGroqCostWithFallbackAllowance(
    "openai/gpt-oss-20b",
    "openai/gpt-oss-120b",
    5_000,
    500,
    3_000,
    1_000,
  );
  if (Math.abs(cost - (primaryWorstCase + fallbackActual)) > 0.000001) {
    throw new Error(`Fallback cost allowance was not included: ${cost}`);
  }
});

Deno.test("a rejected request is free, an unclear failure is not", () => {
  for (const status of [401, 403, 404, 413, 429]) if (!wasNotBilled(status)) throw new Error(`${status} should be free`);
  for (const status of [200, 400, 500, 502, 503]) if (wasNotBilled(status)) throw new Error(`${status} may have been billed`);
});

Deno.test("falling back after a rejected request costs only the backup model", () => {
  const args = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", 2_748, 138, 10_000, 1_024] as const;
  const cost = estimateGroqCostWithFallbackAllowance(...args, true);
  if (cost !== estimateGroqCostUsd("openai/gpt-oss-20b", 2_748, 138)) throw new Error(`charged ${cost}`);
  if (!(estimateGroqCostWithFallbackAllowance(...args) > cost)) throw new Error("unclear failures keep the allowance");
});

Deno.test("missing usage is estimated near the real size, and never below it", () => {
  // Measured chats: about 3.6 characters per token. Three keeps a margin without charging seven times too much.
  const estimated = estimateTokens(10_000);
  if (estimated < 2_750 || estimated > 4_000) throw new Error(`estimated ${estimated}`);
});
