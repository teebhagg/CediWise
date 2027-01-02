/** First-visit guides for screens that new users find hard to read. Plain language, no claims about bank data. */
export type FeatureIntroKey =
  | "ai-assistant"
  | "debt"
  | "savings-vault"
  | "recurring"
  | "budget-categories"
  | "budget-income"
  | "salary-calculator"
  | "budget-insights"
  | "budget-templates"
  | "sme-ledger"
  | "sme-threshold"
  | "sync-queue"
  | "real-or-scam";

export type FeatureIntro = {
  title: string;
  what: string;
  steps: readonly string[];
  note: string;
};

export const FEATURE_INTROS: Record<FeatureIntroKey, FeatureIntro> = {
  "ai-assistant": {
    title: "CediWise AI",
    what: "Kwadwo is an AI that explains your money. AI is on for your account.",
    steps: [
      "Your message and the money details needed to answer it go to Groq, the company that runs the AI.",
      "He remembers what you tell him about yourself, so his answers fit your life.",
      "In your budget chat, he can prepare changes like a new limit. Nothing is saved until you confirm.",
      "To see or clear what he remembers, or turn AI off, go to Profile, then AI and memory.",
    ],
    note: "AI can make mistakes. Check important figures before you act on them.",
  },
  "real-or-scam": {
    title: "Real or Scam?",
    what: "Practise spotting money scams before one reaches you. Read each message and decide if it is real or a trick.",
    steps: [
      "Pick a level. Each has 10 situations that get harder as you go.",
      "Tap Real or Scam. You see straight away why, and what gave it away.",
      "Score 7 out of 10 to open the next level. 9 fills two signal bars and 10 fills all three.",
      "The Call is always open: ten warning signs for calls from strangers. It is not scored.",
    ],
    note: "Every message here is made up. Your scores are saved to your account, and CediWise looks at them in total to see which tricks people miss.",
  },
  debt: {
    title: "Debt Dashboard",
    what: "Track every debt you owe in one place, see what each one costs you each month, and check your debt-to-income ratio.",
    steps: [
      "Use Add Debt to record a debt with its balance, interest rate and monthly installment.",
      "When you pay, tap Record Payment on that debt so its balance and estimate update.",
      "Ask about debt payoff opens a chat with ways to clear debt faster.",
      "Closed debts and payment history stay below, so nothing is lost.",
    ],
    note: "Estimates use the figures you enter. They are not a statement from your lender.",
  },
  "savings-vault": {
    title: "Savings Vault",
    what: "Your savings total in CediWise. It counts the money you started with and any budget cycle that ended with money left over.",
    steps: [
      "Set your starting balance: your best estimate of what you already saved. Use the button at the top right.",
      "When a budget cycle ends with money unspent, that amount is added here automatically.",
      "Use the filters to see all entries, surpluses, or only your starting balance.",
    ],
    note: "This total is not linked to your bank or MoMo account, so it can differ from your real balance.",
  },
  recurring: {
    title: "Recurring Expenses",
    what: "Bills and subscriptions that repeat each month, such as rent, data or a streaming plan. They count toward your budget every month without you adding them again.",
    steps: [
      "Add a recurring expense with its amount and category, so it is counted every month.",
      "Pause an expense to stop it counting for now. Resume it when you want it back.",
      "Delete an expense to remove it. Then pull down on Budget to update the totals.",
    ],
    note: "Recurring amounts are estimates for planning. Check them against what you actually pay.",
  },
  "budget-categories": {
    title: "Budget Categories",
    what: "The spending groups in your budget, each with a monthly limit. Expenses are sorted into categories so you can see where the money goes.",
    steps: [
      "Set a limit on a category to cap what you plan to spend in it each cycle.",
      "Create a new category to track something specific, such as transport or school fees.",
      "Archive a category you no longer use. Its past expenses stay in your history.",
    ],
    note: "You cannot add a new category while your planned allocations already exceed your take-home pay.",
  },
  "budget-income": {
    title: "Income Sources",
    what: "Every amount of money that comes in during a budget cycle. Your primary salary is the main one; side income is anything extra.",
    steps: [
      "Your primary income sets the base for your budget split between Needs, Wants and Savings.",
      "Add side income, such as freelance or business money, as a separate source.",
      "Turn deductions on for a salary to see the amount after tax and SSNIT estimates.",
    ],
    note: "Deduction amounts are estimates from the built-in tax settings, not a payslip.",
  },
  "salary-calculator": {
    title: "Tax & Salary Calculator",
    what: "Estimates your take-home pay from your gross monthly salary, after PAYE tax and SSNIT contributions.",
    steps: [
      "Enter your gross monthly salary in cedis.",
      "Read the estimate: tax, SSNIT and your net take-home pay.",
      "Tap View official rule source to check the rules this estimate uses.",
    ],
    note: "This is an estimate. Your employer's payroll is the final word on what you are paid.",
  },
  "budget-insights": {
    title: "Budget Insights",
    what: "A summary of your spending over a period you choose, so you can spot patterns, such as the category that takes the most money.",
    steps: [
      "Pick a range, such as one week, one month or one year.",
      "Read the total spent and which categories drive it.",
      "Ask the assistant from here for suggestions based on these numbers.",
    ],
    note: "Insights describe the expenses you have logged. Missing expenses make them look better than they are.",
  },
  "budget-templates": {
    title: "Budget Templates",
    what: "Ready-made budget splits and category setups you can apply to your budget as a starting point.",
    steps: [
      "Create a budget first. A template is applied to an existing budget.",
      "Choose a template and apply it to your budget.",
      "Applying a template changes your current plan, so review it afterwards.",
    ],
    note: "Templates are starting points, not financial advice. Adjust them to your own income and needs.",
  },
  "sme-ledger": {
    title: "Business Ledger",
    what: "Records your business sales and expenses, with VAT tracked on each entry, for a business you run alongside your personal budget.",
    steps: [
      "Set up your business first: choose what you sell so the right categories are used.",
      "Open the transaction form to record a sale or an expense. Use filters to find entries and export them as CSV.",
      "If a correction conflicts with a later change, open the transaction to resolve it. Waiting changes show here until they sync.",
    ],
    note: "Business records are kept on your account. Check VAT figures with your accountant or GRA before filing.",
  },
  "sme-threshold": {
    title: "Turnover Threshold",
    what: "Checks your recorded sales over the last 12 months against the limit for the GRA Modified Taxation Scheme.",
    steps: [
      "Keep your sales recorded so the 12-month total is current.",
      "Confirm the eligibility conditions to see the estimate. Tick only what applies to your business.",
      "Read the usage level. At the limit, confirm your position with GRA.",
    ],
    note: "This is a check on your own records. It does not verify your eligibility with GRA.",
  },
  "sync-queue": {
    title: "Sync Queue",
    what: "Changes you made that have not reached the server yet, such as expenses added while you were offline.",
    steps: [
      "Items listed here will send automatically when you are back online.",
      "If an item cannot be saved, tap it to retry or review it.",
      "Cancel a deletion here to restore the expense to your budget.",
    ],
    note: "Nothing is lost while it waits. Items stay on this device until they sync.",
  },
};
