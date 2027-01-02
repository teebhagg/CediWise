/** The "check yours" sums for each learning path. Pure: no storage, no screens. */
import { calculatePayeSsnit, DEFAULT_SSNIT_MONTHLY_CAP_GHS_2026 } from "@/calculators/paye-ssnit";
import { calculateTbillProjection } from "@/calculators/tbill-simulator";
import { money, parseMonths, parsePercent } from "@/utils/calculatorInput";
import { parseAmount } from "@/utils/moneyProjects/rentAdvance";

export type CheckField = {
  id: string;
  label: string;
  kind: "amount" | "whole" | "percent" | "text" | "choice";
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: string;
  /** Left out of the "still to fill in" count. */
  optional?: boolean;
};

export type CheckInputs = Record<string, string>;

export type CheckResult = {
  label: string;
  value: string;
  /** good: nothing to chase. look: something to ask about. stop: do not go ahead yet. */
  tone: "good" | "look" | "stop";
  note: string;
  rows: { label: string; value: string }[];
  /** Ready to send to the person or office that can fix it. */
  message?: string;
};

const cents = (amount: number) => Math.round(amount * 100);
const minus = (a: number, b: number) => (cents(a) - cents(b)) / 100;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The error to show under a field, or undefined. Nothing typed is not an error. */
export function fieldError(field: CheckField, value: string | undefined): string | undefined {
  const typed = value?.trim();
  if (!typed) return undefined;
  if (field.kind === "amount" && parseAmount(typed) === null) return "Enter an amount like 1500 or 1500.50.";
  if (field.kind === "whole" && !/^\d{1,3}$/.test(typed)) return "Enter a whole number, like 12.";
  if (field.kind === "percent" && parsePercent(typed) === null) return "Enter a percentage from 0 to 100.";
  return undefined;
}

/** PAYE on pay left after SSNIT, using the resident monthly bands. */
const payeOn = (taxable: number) => calculatePayeSsnit({ grossSalary: taxable, ssnitRate: 0 }).payeAmount;

/** Payroll systems round differently, so a difference up to this is not worth chasing. */
const PAYSLIP_TOLERANCE = 1;

export function checkPayslip(inputs: CheckInputs): CheckResult | null {
  const gross = parseAmount(inputs.gross ?? "");
  const basic = parseAmount(inputs.basic ?? "");
  const paye = parseAmount(inputs.paye ?? "");
  const ssnit = parseAmount(inputs.ssnit ?? "");
  if (!gross || !basic || paye === null || ssnit === null) return null;
  if (basic > gross) {
    return { label: "Check your entries", value: "Basic is above gross", tone: "look", rows: [], note: "Basic salary is part of gross pay, so it can’t be larger. Check both lines on your payslip." };
  }
  const expectedSsnit = calculatePayeSsnit({ grossSalary: basic }).ssnitAmount;
  const expectedPaye = payeOn(minus(gross, expectedSsnit));
  const ssnitGap = minus(ssnit, expectedSsnit);
  const payeGap = minus(paye, expectedPaye);
  const rows = [
    { label: "SSNIT we expect", value: money(expectedSsnit) },
    { label: "SSNIT on your payslip", value: money(ssnit) },
    { label: "Income tax we expect", value: money(expectedPaye) },
    { label: "Income tax on your payslip", value: money(paye) },
  ];
  const notes: string[] = [];
  const asks: string[] = [];
  if (ssnit === 0) {
    notes.push("No SSNIT was taken. Ask whether you have been registered.");
    asks.push(`My payslip shows no SSNIT. I expected about ${money(expectedSsnit)}, which is 5.5% of my basic salary.`);
  } else if (Math.abs(ssnitGap) > PAYSLIP_TOLERANCE) {
    notes.push(`SSNIT is ${money(Math.abs(ssnitGap))} ${ssnitGap > 0 ? "more" : "less"} than 5.5% of your basic salary.`);
    asks.push(`SSNIT is ${money(ssnit)}. I expected about ${money(expectedSsnit)}, which is 5.5% of my basic salary.`);
  }
  if (payeGap > PAYSLIP_TOLERANCE) {
    notes.push(`Income tax is ${money(payeGap)} more than the monthly bands give. A bonus, overtime or back pay can explain it.`);
    asks.push(`Income tax is ${money(paye)}. I expected about ${money(expectedPaye)} from the GRA monthly bands.`);
  } else if (payeGap < -PAYSLIP_TOLERANCE) {
    notes.push(`Income tax is ${money(-payeGap)} less than the monthly bands give. A tax relief or provident fund can explain it. If you have neither, ask.`);
    asks.push(`Income tax is ${money(paye)}. I expected about ${money(expectedPaye)} from the GRA monthly bands. Is a relief or provident fund included?`);
  }
  if (asks.length === 0) {
    return { label: "Your payslip", value: "Matches", tone: "good", rows, note: "Both deductions are within ₵1 of what the rules give." };
  }
  return {
    label: "Your payslip", value: "Ask about it", tone: "look", rows, note: notes.join(" "),
    message: `Hello, please could you explain the deductions on my payslip for [month]?\n\n${asks.join("\n")}\n\nPlease share how each figure was worked out. Thank you.`,
  };
}

export const SSNIT_FULL_PENSION_MONTHS = 180;
const SSNIT_TIER_ONE_SHARE = 0.135;

export function checkSsnit(inputs: CheckInputs): CheckResult | null {
  const worked = parseMonths(inputs.worked ?? "");
  const shown = /^\d{1,3}$/.test(inputs.shown?.trim() ?? "") ? Number(inputs.shown) : null;
  const basic = parseAmount(inputs.basic ?? "");
  if (!worked || shown === null || !basic) return null;
  const missing = Math.max(0, worked - shown);
  const monthly = Math.round(Math.min(basic, DEFAULT_SSNIT_MONTHLY_CAP_GHS_2026) * SSNIT_TIER_ONE_SHARE * 100) / 100;
  const total = /^\d{1,3}$/.test(inputs.total?.trim() ?? "") ? Number(inputs.total) : null;
  const rows = [
    { label: "Months you worked", value: String(worked) },
    { label: "Months SSNIT shows", value: String(shown) },
    ...(missing > 0 ? [{ label: "Contributions not showing, about", value: money(missing * monthly) }] : []),
    ...(total !== null ? [{
      label: "Months to a full pension at 60",
      value: total >= SSNIT_FULL_PENSION_MONTHS ? "Reached" : `${SSNIT_FULL_PENSION_MONTHS - total} to go`,
    }] : []),
  ];
  if (missing === 0) {
    return { label: "Your record", value: "Up to date", tone: "good", rows, note: "Every month you worked is on your statement." };
  }
  if (missing === 1) {
    return {
      label: "Your record", value: "1 month missing", tone: "look", rows,
      note: "If it is last month, it may not be late yet: employers have until 14 days into the next month. Look again after that.",
    };
  }
  return {
    label: "Your record", value: `${missing} months missing`, tone: "look", rows,
    note: "Ask your employer first. If they can’t show proof of payment, report it to SSNIT. The cedi figure uses today’s basic salary for every month.",
    message: `Hello, I would like to report SSNIT contributions that are not on my statement.\n\nFull name: [your name]\nGhana Card number: [your number]\nMonths missing: ${missing} [list each month]\nEmployer: [company or owner’s full name]\nEmployer’s address and phone: [address, phone]\n\nMy payslips for those months are attached.`,
  };
}

const RELIEF = { family: 1200, child: 600, elder: 1000, age: 1500, training: 2000 };

export function checkRelief(inputs: CheckInputs): CheckResult | null {
  const pay = parseAmount(inputs.pay ?? "");
  const { family, children, elders, age, training } = inputs;
  if (!pay || !family || !children || !elders || !age || !training) return null;
  const items = [
    { label: "Marriage or responsibility", value: family === "yes" ? RELIEF.family : 0 },
    { label: "Children’s education", value: Number(children) * RELIEF.child },
    { label: "Older relatives", value: Number(elders) * RELIEF.elder },
    { label: "Aged 60 or over", value: age === "yes" ? RELIEF.age : 0 },
    { label: "Job training", value: training === "yes" ? RELIEF.training : 0 },
  ].filter((item) => item.value > 0);
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const rows = items.map((item) => ({ label: item.label, value: money(item.value) }));
  if (total === 0) {
    return { label: "Tax you could save", value: money(0), tone: "good", rows, note: "None of these reliefs fit you now. Come back if your family or studies change." };
  }
  const taxable = calculatePayeSsnit({ grossSalary: pay }).chargeableIncome;
  const saved = (cents(payeOn(taxable)) - cents(payeOn(Math.max(0, taxable - total / 12)))) * 12 / 100;
  rows.push({ label: "Relief for the year", value: money(total) });
  if (saved === 0) {
    return { label: "Tax you could save", value: money(0), tone: "good", rows, note: "At this pay you pay no income tax, so a relief has nothing to reduce." };
  }
  const names = items.map((item) => `- ${item.label}`).join("\n");
  return {
    label: "Tax you could save in a year, about", value: money(saved), tone: "look", rows,
    note: "Relief lowers the pay that is taxed, not the tax itself, so you save part of it. GRA decides what you qualify for.",
    message: `Hello, I would like to apply for personal tax relief for [year]. I believe I qualify for:\n\n${names}\n\nPlease could you complete the employer’s part of the GRA Tax Relief Application Form with me? Thank you.`,
  };
}

const COVER = { bank: 6250, sdi: 1250 } as const;

export function checkProtection(inputs: CheckInputs): CheckResult | null {
  const amount = parseAmount(inputs.amount ?? "");
  const cover = COVER[inputs.type as keyof typeof COVER];
  if (!amount || !cover) return null;
  const protectedAmount = Math.min(amount, cover);
  const above = minus(amount, protectedAmount);
  const rows = [
    { label: "Limit at this institution", value: money(cover) },
    { label: "Above the limit", value: money(above) },
  ];
  return above === 0
    ? { label: "Protected", value: money(protectedAmount), tone: "good", rows, note: "All of it is within the limit, if the institution is licensed and this is a deposit." }
    : { label: "Protected", value: money(protectedAmount), tone: "look", rows, note: "If the institution failed, this scheme would not pay the rest. You would have to claim it from the receiver." };
}

export function checkTbill(inputs: CheckInputs): CheckResult | null {
  const amount = parseAmount(inputs.amount ?? "");
  const rate = parsePercent(inputs.rate ?? "");
  const days = Number(inputs.days);
  if (!amount || !rate || !days) return null;
  const projection = calculateTbillProjection({ principal: amount, annualRate: rate / 100, tenorDays: days });
  if (!projection) return null;
  return {
    label: `After ${days} days`, value: money(projection.maturityAmount), tone: "good",
    rows: [{ label: "You put in", value: money(amount) }, { label: "Interest", value: money(projection.interestEarned) }],
    note: "Before any charges from the bank or broker. Prices rise too, so compare the rate with inflation.",
  };
}

export function checkLoan(inputs: CheckInputs): CheckResult | null {
  const received = parseAmount(inputs.received ?? "");
  const repay = parseAmount(inputs.repay ?? "");
  const days = parseMonths(inputs.days ?? "", 999);
  const { listed, shown, bundled } = inputs;
  if (!received || !repay || !days || !listed || !shown || !bundled) return null;
  if (repay < received) {
    return { label: "Check your entries", value: "Repayment is too low", tone: "look", rows: [], note: "You would normally pay back more than you receive. Check both amounts." };
  }
  const cost = minus(repay, received);
  const perHundred = (cost / received) * 100;
  const rows = [
    { label: "Cost of the loan", value: money(cost) },
    { label: "For every ₵100 you receive", value: money(perHundred) },
    { label: "Same cost over 30 days", value: `${((perHundred * 30) / days).toFixed(1)}%` },
  ];
  const reasons = [
    listed === "no" && "The lender is not on the Bank of Ghana’s list.",
    listed === "unsure" && "You have not checked the Bank of Ghana’s list yet.",
    shown === "no" && "It has not shown you the total cost and due date.",
    bundled === "yes" && "It makes you buy something else to get the loan.",
  ].filter(Boolean) as string[];
  if (reasons.length > 0) {
    return { label: "Before you borrow", value: "Don’t take it yet", tone: "stop", rows, note: reasons.join(" ") };
  }
  return {
    label: "Before you borrow", value: `Costs ${money(cost)}`, tone: "good", rows,
    note: `It passes these three checks. Take it only if you can spare ${money(repay)} in ${plural(days, "day")} after food, rent and transport.`,
  };
}

const PROVIDER: Record<string, string> = { mtn: "MTN MoMo", telecel: "Telecel Cash", at: "AT Money", bank: "Bank account" };

export function checkFraudReport(inputs: CheckInputs): CheckResult | null {
  const amount = parseAmount(inputs.amount ?? "");
  const when = inputs.when?.trim();
  const provider = PROVIDER[inputs.provider ?? ""];
  if (!amount || !when || !provider) return null;
  const line = (label: string, value: string | undefined, blank: string) => `${label}: ${value?.trim() || `[${blank}]`}`;
  return {
    label: "Your report", value: "Ready to send", tone: "good", rows: [],
    note: "Send the same words to your provider and to the Cyber Security Authority, so both have the same facts.",
    message: [
      "Hello, I would like to report fraud on my account.", "",
      line("Account", provider, ""),
      line("Amount", money(amount), ""),
      line("When", when, ""),
      line("Money went to", inputs.to, "number or name, if you know it"),
      line("Transaction ID", inputs.reference, "from the SMS or your statement"),
      "", "Please hold the money if it is still there, and give me a reference number for this report.",
    ].join("\n"),
  };
}
