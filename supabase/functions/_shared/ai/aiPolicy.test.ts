import {
  AI_CONSENT_POLICY_VERSION,
  AI_MONTHLY_COST_CAP_USD,
  isWithinPushQuietHours,
  localCalendarDate,
} from "./aiPolicy.ts";
import { estimateGroqCostUsd, estimateGroqCostWithFallbackAllowance, estimateMaximumGroqCostUsd } from "./aiCostTracker.ts";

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
