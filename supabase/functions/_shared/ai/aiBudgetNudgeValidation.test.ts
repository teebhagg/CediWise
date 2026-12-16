import { parseBudgetNudgeResponse } from "./aiBudgetNudgeValidation.ts";

Deno.test("parseBudgetNudgeResponse accepts valid nudge output and trims strings", () => {
  const result = parseBudgetNudgeResponse(JSON.stringify({
    should_nudge: true,
    title: "  Budget check  ",
    body: "  You are close to your limit.  ",
    initial_message: "  Let's review your plan.  ",
  }));

  if (
    result?.should_nudge !== true || result.title !== "Budget check" ||
    result.body !== "You are close to your limit." ||
    result.initial_message !== "Let's review your plan."
  ) {
    throw new Error("Expected a trimmed valid nudge");
  }
});

Deno.test("parseBudgetNudgeResponse accepts an explicit no-nudge result", () => {
  const result = parseBudgetNudgeResponse('{"should_nudge":false}');
  if (result?.should_nudge !== false) {
    throw new Error("Expected a valid no-nudge result");
  }
});

Deno.test("parseBudgetNudgeResponse fails closed for malformed or incomplete output", () => {
  const invalidValues: unknown[] = [
    null,
    "not json",
    "[]",
    "{}",
    JSON.stringify({ should_nudge: "yes" }),
    JSON.stringify({ should_nudge: true, title: "Title", body: "Body" }),
    JSON.stringify({
      should_nudge: true,
      title: " ",
      body: "Body",
      initial_message: "Message",
    }),
  ];

  for (const value of invalidValues) {
    if (parseBudgetNudgeResponse(value) !== null) {
      throw new Error("Expected malformed nudge output to be rejected");
    }
  }
});
