import { recentHistory, worthRemembering } from "./aiMemoryGate.ts";

Deno.test("skips the memory step for plain questions and commands", () => {
  for (const text of [
    "Where is most of my money going?", "Am I on track with savings?", "how can i cut transport",
    "Log 15 for transport today", "Raise my transport limit to 950", "Change my split to 50/30/20", "Show my full breakdown",
  ]) if (worthRemembering(text)) throw new Error(`should skip: ${text}`);
});

Deno.test("keeps the memory step whenever the user may be telling us something", () => {
  for (const text of [
    "I now give my mother 400 cedis a month", "My wedding is in December", "Forget what I said about the loan",
    "Remember that I hate borrowing", "Log 50 for baby milk, we just had a baby", "Create a school category because my son starts in January",
    "Should I save more? My wife is pregnant", "How do I budget now that I lost my job?", "Add 200 for rent. I moved to Kumasi",
    "Me sika asa", "call me Ama",
  ]) if (!worthRemembering(text)) throw new Error(`should keep: ${text}`);
});

Deno.test("resends only recent history, with long answers shortened", () => {
  const history = Array.from({ length: 24 }, (_, i) => ({ role: i % 2 ? "assistant" as const : "user" as const, content: `${i} ${"x".repeat(3_000)}` }));
  const kept = recentHistory(history);
  if (kept.length !== 10 || !kept[9].content.startsWith("23")) throw new Error("not the newest ten");
  if (kept[9].content.length > 710) throw new Error("answer not shortened");
  if (kept[8].content.length < 2_000) throw new Error("the user's own words were cut too short");
});
