import { safeAIErrorName } from "./aiSafeDiagnostics.ts";

Deno.test("safeAIErrorName preserves only known runtime error names", () => {
  const timeout = new Error("request contained private financial context");
  timeout.name = "AbortError";
  if (safeAIErrorName(timeout) !== "AbortError") {
    throw new Error("Expected AbortError to be preserved");
  }

  const custom = new Error("user id and response content");
  custom.name = "user-123 ₵4500";
  if (safeAIErrorName(custom) !== "Error") {
    throw new Error("Expected custom error details to be redacted");
  }
});

Deno.test("safeAIErrorName handles non-Error values without stringifying them", () => {
  const result = safeAIErrorName({ userId: "private-user", content: "private context" });
  if (result !== "UnknownError") {
    throw new Error("Expected non-Error values to be redacted");
  }
});
