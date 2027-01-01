import { costAfterFailure, groqChatCompletion } from "./groqClient.ts";

Deno.test("Groq requests are aborted at the configured timeout", async () => {
  const originalFetch = globalThis.fetch;
  const keepAlive = setTimeout(() => {}, 20);
  const observedSignals: AbortSignal[] = [];
  globalThis.fetch = (_input, init) => {
    const observedSignal = init?.signal as AbortSignal;
    observedSignals.push(observedSignal);
    return new Promise<Response>((_resolve, reject) => {
      observedSignal.addEventListener("abort", () => reject(new DOMException("Timed out", "AbortError")), { once: true });
    });
  };

  try {
    let aborted = false;
    try {
      await groqChatCompletion({
        apiKey: "synthetic",
        apiUrl: "https://groq.invalid/test",
        model: "openai/gpt-oss-20b",
        messages: [{ role: "user", content: "synthetic" }],
        stream: false,
        timeoutMs: 5,
      });
    } catch (error) {
      aborted = error instanceof DOMException && error.name === "AbortError";
    }
    if (!aborted || !observedSignals[0]?.aborted) throw new Error("Provider call did not abort at the configured timeout");
  } finally {
    clearTimeout(keepAlive);
    globalThis.fetch = originalFetch;
  }
});

Deno.test("Groq nonempty responses without usage reserve maximum output tokens", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: "answer with separate reasoning tokens" } }],
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const result = await groqChatCompletion({
      apiKey: "synthetic",
      apiUrl: "https://groq.invalid/test",
      model: "openai/gpt-oss-20b",
      messages: [{ role: "user", content: "synthetic" }],
      stream: false,
      maxTokens: 73,
    });
    if (result.outputTokens !== 73) throw new Error("Missing usage must reserve the configured output maximum");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("malformed Groq bodies use the configured fallback", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return new Response("not-json", { status: 200 });
    return new Response(JSON.stringify({
      choices: [{ message: { content: "fallback result" } }],
      usage: { prompt_tokens: 10, completion_tokens: 3 },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const result = await groqChatCompletion({
      apiKey: "synthetic",
      apiUrl: "https://groq.invalid/test",
      model: "openai/gpt-oss-20b",
      fallbackModel: "openai/gpt-oss-120b",
      messages: [{ role: "user", content: "synthetic" }],
      stream: false,
    });
    if (result.model !== "openai/gpt-oss-120b" || calls !== 2) {
      throw new Error("Malformed primary body must retry with the fallback model");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

async function withReplies(statuses: number[], run: () => Promise<void>) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    const status = statuses.shift() ?? 500;
    return new Response(JSON.stringify(status === 200
      ? { choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 10, completion_tokens: 3 } }
      : { error: { message: "refused" } }), { status });
  };
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}
const askWithFallback = () => groqChatCompletion({
  apiKey: "synthetic", apiUrl: "https://groq.invalid/test", model: "openai/gpt-oss-120b", fallbackModel: "openai/gpt-oss-20b",
  messages: [{ role: "user", content: "synthetic" }], stream: false,
});

Deno.test("a refused main model is reported as not billed; an unclear failure is not", async () => {
  await withReplies([429, 200], async () => {
    if ((await askWithFallback()).primaryNotBilled !== true) throw new Error("429 should be free");
  });
  await withReplies([500, 200], async () => {
    if ((await askWithFallback()).primaryNotBilled !== false) throw new Error("500 may have been billed");
  });
});

Deno.test("a failure is free only when every attempt was refused", async () => {
  for (const [statuses, expected] of [[[429, 429], 0], [[500, 429], 5], [[429, 500], 5]] as [number[], number][]) {
    await withReplies([...statuses], async () => {
      const error = await askWithFallback().then(() => null, (e) => e);
      if (costAfterFailure(error, 5) !== expected) throw new Error(`${statuses}: ${costAfterFailure(error, 5)}`);
    });
  }
});
