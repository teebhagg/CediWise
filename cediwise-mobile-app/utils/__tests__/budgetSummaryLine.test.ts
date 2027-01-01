import { budgetSummaryLine, freeBudgetSummary } from "@/utils/budgetSummaryLine";

const cat = (id: string, name: string, limitAmount: number, bucket = "needs") => ({ id, name, limitAmount, bucket }) as never;
const tx = (categoryId: string | null, amount: number, bucket = "needs") => ({ categoryId, amount, bucket }) as never;

describe("the reason shown on the free budget card", () => {
  const line = "Transport is ₵92.86 over its limit.";
  it("puts a money warning before the category sentence", () => {
    expect(freeBudgetSummary(line, { score: 60, summary: "At this pace you'll be ₵50.00 short before payday." }))
      .toBe("At this pace you'll be ₵50.00 short before payday. Transport is ₵92.86 over its limit.");
  });
  it("shows the category sentence alone when money should last", () => {
    expect(freeBudgetSummary(line, { score: 100, summary: "Your money should last until payday." })).toBe(line);
    expect(freeBudgetSummary(line, null)).toBe(line);
  });
  it("shows nothing until spending has loaded", () => {
    expect(freeBudgetSummary(null, null)).toBeNull();
  });
});

describe("budget summary line", () => {
  const cats = [cat("t", "Transport", 780), cat("r", "Rent", 600), cat("d", "Dining Out", 400, "wants"), cat("s", "Savings", 800, "savings")];

  it("names the category furthest over its limit first", () => {
    expect(budgetSummaryLine(cats, [tx("t", 800), tx("d", 450, "wants")])).toBe("Dining Out is ₵50.00 over its limit.");
  });

  it("warns about a category in regular use that is nearly spent, but not a paid bill", () => {
    const trips = [tx("t", 300), tx("t", 200), tx("t", 250)];
    expect(budgetSummaryLine(cats, [tx("r", 600), ...trips])).toBe("Transport has used 96% of its limit, with ₵30.00 left.");
  });

  it("otherwise names the biggest spending, never savings", () => {
    expect(budgetSummaryLine(cats, [tx("t", 100), tx("s", 700, "savings")])).toBe("Your biggest spending so far is Transport, at ₵100.00.");
  });

  it("counts spending that has no category", () => {
    expect(budgetSummaryLine(cats, [tx(null, 199)])).toBe("You have spent ₵199.00 so far, with no category chosen yet.");
  });

  it("says so when nothing is logged", () => {
    expect(budgetSummaryLine(cats, [])).toBe("Nothing spent yet this cycle.");
  });
});
