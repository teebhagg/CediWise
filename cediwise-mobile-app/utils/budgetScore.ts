import { formatCurrency } from "./formatCurrency";
import { spendingPace, type PaceInput } from "./cashFlowPrompt";

/**
 * 0-100: will the needs and wants money last until payday? Spending past a limit, and a
 * pace that runs out early, only ever lower it. Money saved never does.
 */
export function computeBudgetScore(
  input: PaceInput & { savingsLimit: number; until?: string },
): { score: number; summary: string } | null {
  const until = input.until ?? "payday";
  const pace = spendingPace(input);
  if (!pace) return null;

  const spentIn = (bucket: string) =>
    input.transactions.reduce((sum, t) => (t.bucket === bucket ? sum + t.amount : sum), 0);
  const needsOver = Math.max(0, spentIn("needs") - input.needsLimit);
  const wantsOver = Math.max(0, spentIn("wants") - input.wantsLimit);
  const short = Math.max(0, pace.projected - pace.allowance);
  const risk = (short + needsOver + wantsOver) / pace.allowance;
  // Never reaches 0 and never levels off, so a bigger overspend always reads worse.
  const score = risk > 0 ? Math.floor(100 / (1 + 3 * risk)) : 100;

  let summary = `Your money should last until ${until}.`;
  if (needsOver > 0 || wantsOver > 0) {
    const [name, over] = needsOver >= wantsOver ? ["Needs", needsOver] : ["Wants", wantsOver];
    summary = `${name} spending is ₵${formatCurrency(over)} over its limit.`;
  } else if (short > 0) {
    summary = `At this pace you'll be ₵${formatCurrency(short)} short before ${until}.`;
  } else if (input.savingsLimit > 0 && spentIn("savings") >= input.savingsLimit) {
    summary = "Savings target reached and spending is on pace.";
  }
  return { score, summary };
}
