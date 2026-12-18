/** Screens that can show a smart tip. Keep in step with the design plan. */
export type SmartTipScreen =
  | "home"
  | "budget"
  | "expenses"
  | "bills"
  | "cash_flow"
  | "debts"
  | "savings"
  | "salary";

export type SmartTip = {
  /** Stable for the same situation, e.g. "budget.running_out:<categoryId>". */
  id: string;
  /** What "Not useful" mutes, e.g. "budget.running_out". */
  kind: string;
  screen: SmartTipScreen;
  tone: "good" | "info" | "careful";
  title: string;
  body: string;
  /** Higher wins. Only one tip is shown per screen. */
  score: number;
  action?: { label: string; run: "navigate" | "preview"; target: string };
  /** Three ready questions for "Ask about this". */
  questions: [string, string, string];
};
