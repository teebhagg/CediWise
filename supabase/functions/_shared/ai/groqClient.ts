import { estimateTokens, wasNotBilled } from "./aiCostTracker.ts";

export type GroqMessage =
  | { role: "system" | "user" | "assistant"; content: string };

export type GroqCompletionResult = {
  content: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
  /** The main model refused before running, so only the backup was billed. */
  primaryNotBilled?: boolean;
};

/** Refused before any model ran, so there is nothing to charge. */
export class GroqNotBilledError extends Error {}

/** What to record when a request fails: nothing if it was refused, the reserved amount if we cannot tell. */
export const costAfterFailure = (error: unknown, reservedUsd: number) => error instanceof GroqNotBilledError ? 0 : reservedUsd;

export async function groqChatCompletion(opts: {
  apiKey: string;
  apiUrl: string;
  model: string;
  messages: GroqMessage[];
  stream: boolean;
  jsonMode?: boolean;
  fallbackModel?: string;
  beforeAttempt?: () => Promise<boolean>;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<GroqCompletionResult> {
  const bodyBase = {
    messages: opts.messages,
    stream: opts.stream,
    max_tokens: opts.maxTokens ?? 1024,
    temperature: opts.jsonMode ? 0.35 : 0.5,
    ...(opts.jsonMode ? { response_format: { type: "json_object" as const } } : {}),
  };

  async function attempt(model: string): Promise<GroqCompletionResult> {
    if (opts.beforeAttempt && !(await opts.beforeAttempt())) {
      throw new Error("AI consent is no longer active");
    }
    const res = await fetch(opts.apiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ...bodyBase, model, ...(model.includes("gpt-oss") ? { reasoning_effort: "low" } : {}) }),
      signal: AbortSignal.timeout(Math.max(1, opts.timeoutMs ?? 30_000)),
    });
    // Keep the request timeout active while the body is consumed, and let
    // malformed/aborted bodies enter the normal conservative retry path.
    const json = await res.json();
    if (!res.ok) {
      const msg =
        typeof json?.error?.message === "string"
          ? json.error.message
          : JSON.stringify(json);
      const text = `Groq ${res.status}: ${msg}`;
      throw wasNotBilled(res.status) ? new GroqNotBilledError(text) : new Error(text);
    }
    const choice = json?.choices?.[0];
    const content = choice?.message?.content ?? "";
    const usage = json?.usage ?? {};
    const reportedInputTokens = Number(usage.prompt_tokens ?? 0) || 0;
    const reportedOutputTokens = Number(usage.completion_tokens ?? 0) || 0;
    const inputTokens = reportedInputTokens > 0
      ? reportedInputTokens
      : estimateTokens(opts.messages.reduce((total, message) => total + message.content.length, 0));
    const outputTokens = reportedOutputTokens > 0
      ? reportedOutputTokens
      // Reasoning tokens may not be included in visible message content.
      : opts.maxTokens ?? 1024;
    return {
      content: String(content ?? ""),
      inputTokens,
      outputTokens,
      model,
    };
  }

  try {
    return await attempt(opts.model);
  } catch (e) {
    if (e instanceof Error && e.message === "AI consent is no longer active") throw e;
    if (opts.fallbackModel && opts.fallbackModel !== opts.model) {
      const primaryNotBilled = e instanceof GroqNotBilledError;
      try {
        return { ...await attempt(opts.fallbackModel), primaryNotBilled };
      } catch (fallbackError) {
        // Only free when both were refused.
        if (fallbackError instanceof GroqNotBilledError && !primaryNotBilled) throw new Error(fallbackError.message);
        throw fallbackError;
      }
    }
    throw e;
  }
}
