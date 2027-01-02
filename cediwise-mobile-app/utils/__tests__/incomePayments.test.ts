import { checkPaymentForm, coverMessage, fundingMessage, taxHeldBack, type PaymentForm } from "../incomePayments";

const form = (over: Partial<PaymentForm> = {}): PaymentForm => ({ amount: "800", receivedOn: "2027-02-10", tax: "", payer: "", note: "", ...over });
const rules = { kind: "payment" as const, earliest: "2027-01-20", today: "2027-02-10" };

describe("checkPaymentForm", () => {
  it("needs only an amount and a date", () => {
    expect(checkPaymentForm(form(), rules)).toEqual({
      fields: { amountReceived: 800, receivedOn: "2027-02-10", taxWithheld: null, payer: null, note: null },
    });
  });
  it("keeps the optional details, and tells zero tax from unknown tax", () => {
    expect(checkPaymentForm(form({ amount: "1,200.50", tax: "0", payer: " Ama ", note: " Logo " }), rules)).toEqual({
      fields: { amountReceived: 1200.5, receivedOn: "2027-02-10", taxWithheld: 0, payer: "Ama", note: "Logo" },
    });
  });
  it.each([
    ["amount", { amount: "" }], ["amount", { amount: "0" }], ["amount", { amount: "-5" }], ["amount", { amount: "1.234" }],
    ["tax", { tax: "abc" }], ["receivedOn", { receivedOn: "2027-02-11" }], ["receivedOn", { receivedOn: "2027-01-19" }],
  ])("explains a wrong %s: %j", (field, over) => {
    const result = checkPaymentForm(form(over), rules);
    expect("errors" in result && Object.keys(result.errors)).toEqual([field]);
  });
  it("lets starting money be zero", () => {
    expect(checkPaymentForm(form({ amount: "0" }), { ...rules, kind: "opening" })).toHaveProperty("fields.amountReceived", 0);
  });
});

describe("messages", () => {
  const cover = (leftNow: number) => coverMessage({ leftNow, planIncome: 1500 });
  it("rounds cover down and switches to days under a week", () => {
    expect(cover(3400)).toBe("You’re covered for about 9 weeks.");
    expect(cover(400)).toBe("You’re covered for about 1 week.");
    expect(cover(200)).toBe("You’re covered for about 4 days.");
    expect(cover(0)).toBe("There’s no money left to cover the days ahead.");
    expect(cover(-50)).toBe("You’ve spent ₵50 more than has come in.");
  });
  it("says how much of the budget has come in", () => {
    expect(fundingMessage({ cycleIncome: 900, planIncome: 1500, buffer: 0 })).toBe("₵900 of your ₵1,500 budget has come in.");
    expect(fundingMessage({ cycleIncome: 1500, planIncome: 1500, buffer: 0 })).toBe("Your ₵1,500 budget is covered.");
    expect(fundingMessage({ cycleIncome: 1500, planIncome: 1500, buffer: 1900 }))
      .toBe("Your ₵1,500 budget is covered, with ₵1,900 kept for later months.");
  });
});

it("adds up tax held back in one calendar year", () => {
  const row = (receivedOn: string, taxWithheld: number | null) => ({ receivedOn, taxWithheld });
  expect(taxHeldBack([row("2026-12-31", 50), row("2027-01-01", 0.1), row("2027-05-01", 0.2), row("2027-06-01", null)], "2027")).toBe(0.3);
});
