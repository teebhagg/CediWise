import { budgetTips } from "@/utils/smartTips/budgetTips";

const cycle = { startDate: "2026-12-01", endDate: "2026-12-31" };
const cat = (id: string, name: string, limitAmount: number, bucket = "needs") => ({ id, name, limitAmount, bucket }) as never;
const spend = (categoryId: string | null, amount: number, day: number) => ({ categoryId, amount, occurredAt: `2026-12-${String(day).padStart(2, "0")}T12:00:00Z` }) as never;
const cats = [cat("t", "Transport", 1000), cat("d", "Dining Out", 400, "wants"), cat("s", "Savings", 500, "savings")];
const tips = (transactions: never[], day = 20, categories = cats) =>
  budgetTips({ categories, transactions, cycle, now: new Date(`2026-12-${String(day).padStart(2, "0")}T12:00:00Z`), screen: "budget" });

describe("budget tips", () => {
  it("leaves a passed or nearly reached limit to the limit suggestion", () => {
    expect(tips([spend("t", 1100, 20)])).toEqual([]);
    expect(tips([spend("t", 300, 5), spend("t", 300, 12), spend("t", 290, 19)])).toEqual([]);
  });
  it("warns when regular spending will pass the limit, with a daily amount that fits", () => {
    const [tip] = tips([spend("t", 240, 5), spend("t", 240, 12), spend("t", 240, 19)]);
    expect(tip).toMatchObject({ kind: "budget.running_out", title: "Transport is going fast" });
    expect(tip.body).toBe("You have used ₵720.00 of ₵1,000.00, with 11 days to go. About ₵25.45 a day keeps you inside the limit.");
  });
  it("does not treat one large bill as a pace", () => {
    expect(tips([spend("t", 900, 19)])).toEqual([]);
  });
  it("asks for missing entries after four quiet days, not before", () => {
    expect(tips([spend("t", 10, 17)])).toEqual([]);
    expect(tips([spend("t", 10, 16)])[0].title).toBe("Nothing logged since 16 December");
    expect(tips([], 3)).toEqual([]);
    expect(tips([], 4)[0].title).toBe("Nothing logged this cycle");
  });
  it("says nothing outside the cycle or when everything is fine", () => {
    expect(budgetTips({ categories: cats, transactions: [spend("t", 1100, 20)], cycle, now: new Date("2027-01-02T12:00:00Z"), screen: "budget" })).toEqual([]);
    expect(tips([spend("t", 100, 20)])).toEqual([]);
  });
});
