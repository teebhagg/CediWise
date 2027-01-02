import { getLearningPath, LEARNING_PATHS, PATH_GROUPS } from "@/constants/learningPaths";
import { LESSON_MAP } from "@/constants/lessons";
import {
  checkFraudReport, checkLoan, checkPayslip, checkProtection, checkRelief, checkSsnit, checkTbill, fieldError,
} from "@/utils/learningPathChecks";
import { followUpDate, getPathProgress, stepAfter } from "@/utils/learningPathProgress";
import { resolveWebUrl } from "@/utils/literacyWebLinks";

const OFFICIAL = /^https:\/\/([a-z.]+\.)?(gra\.gov\.gh|ssnit\.org\.gh|bog\.gov\.gh|gdpc\.gov\.gh|csa\.gov\.gh|databankgroup\.com|mtn\.com\.gh)\//;
const EMPTY = { visited: [], inputs: {}, tasks: [], outcome: null };

describe("learning path content", () => {
  it.each(LEARNING_PATHS)("$id is complete and every rule has a source", (path) => {
    expect([...path.order].sort()).toEqual(["check", "do", "know", "result"]);
    expect(path.order.at(-1)).toBe("result");
    expect(PATH_GROUPS.some((group) => group.id === path.group)).toBe(true);
    for (const fact of path.facts) {
      expect(fact.source.url).toMatch(OFFICIAL);
      expect(resolveWebUrl(fact.source.url!, fact.source.label)).not.toBeNull();
    }
    if (path.lessonId) expect(LESSON_MAP[path.lessonId]).toBeDefined();
    expect(path.outcomes.some((outcome) => outcome.done)).toBe(true);
    // An open answer always says when to come back.
    for (const outcome of path.outcomes) expect(outcome.done).toBe(outcome.followUpDays === undefined);
    for (const list of [path.tasks, path.outcomes, path.check.fields]) expect(new Set(list.map((item) => item.id)).size).toBe(list.length);
  });

  it("uses plain punctuation", () => { expect(JSON.stringify(LEARNING_PATHS)).not.toMatch(/—/); });

  it("still opens links from before the paths were rebuilt", () => {
    expect(getLearningPath("understand-payslip")?.id).toBe("payslip");
    expect(getLearningPath("manage-debt")?.id).toBe("safe-loan");
    expect(getLearningPath("start-budgeting")).toBeNull();
  });
});

describe("path progress", () => {
  const path = getLearningPath("safe-loan")!;
  it("moves from rule to result, and only a finished answer ends it", () => {
    expect(getPathProgress(path, EMPTY)).toMatchObject({ next: "know", started: false, finished: false });
    const read = { ...EMPTY, visited: ["know" as const, "do" as const] };
    expect(getPathProgress(path, read)).toMatchObject({ next: "check", started: true });
    const checked = { ...read, inputs: { received: "500", repay: "600", days: "30", listed: "yes", shown: "yes", bundled: "no" } };
    expect(getPathProgress(path, checked).next).toBe("result");
    expect(getPathProgress(path, { ...checked, outcome: { id: "harassed", on: "2026-12-31", followUpOn: "2027-01-20" } })).toMatchObject({ next: "result", finished: false });
    expect(getPathProgress(path, { ...checked, outcome: { id: "avoided", on: "2026-12-31", followUpOn: null } })).toMatchObject({ next: null, finished: true });
  });
  it("starts fraud with the action, not the reading", () => {
    const fraud = getLearningPath("momo-fraud")!;
    expect(getPathProgress(fraud, EMPTY).next).toBe("do");
    expect(stepAfter(fraud, "do")).toBe("check");
    expect(stepAfter(fraud, "result")).toBeNull();
  });
  it("sets the follow-up across a month end", () => {
    expect(followUpDate(path.outcomes.find((o) => o.id === "harassed")!, "2027-01-20")).toBe("2027-02-09");
    expect(followUpDate(path.outcomes[0], "2027-01-20")).toBeNull();
  });
});

describe("path sums", () => {
  // Basic 4,000, gross 4,220: SSNIT 220, taxable 4,000. GRA bands: 4 + 10 + 507.50 + 83.
  const payslip = { gross: "4220", basic: "4,000", ssnit: "220", paye: "604.50" };
  it("matches a correct payslip", () => {
    expect(checkPayslip(payslip)).toMatchObject({ value: "Matches", tone: "good" });
    expect(checkPayslip({ ...payslip, paye: "605.40" })?.tone).toBe("good");
  });
  it("asks about too much tax, too little tax and missing SSNIT", () => {
    expect(checkPayslip({ ...payslip, paye: "700" })).toMatchObject({ tone: "look", note: expect.stringContaining("₵95.50 more") });
    expect(checkPayslip({ ...payslip, paye: "500" })?.note).toContain("less than the monthly bands");
    expect(checkPayslip({ ...payslip, ssnit: "0" })).toMatchObject({ note: expect.stringContaining("No SSNIT"), message: expect.stringContaining("₵220.00") });
    expect(checkPayslip({ ...payslip, basic: "5000" })?.value).toBe("Basic is above gross");
    expect(checkPayslip({ ...payslip, paye: "" })).toBeNull();
  });
  it("offers no message when there is nothing to report", () => {
    expect(checkPayslip(payslip)?.message).toBeUndefined();
    expect(checkSsnit({ worked: "14", shown: "13", basic: "2000" })?.message).toBeUndefined();
  });
  it("counts missing SSNIT months, and does not alarm about the latest one", () => {
    const input = { worked: "14", shown: "9", basic: "2000", total: "60" };
    const result = checkSsnit(input)!;
    expect(result).toMatchObject({ value: "5 months missing", tone: "look" });
    expect(result.rows).toEqual(expect.arrayContaining([
      { label: "Contributions not showing, about", value: "₵1,350.00" },
      { label: "Months to a full pension at 60", value: "120 to go" },
    ]));
    expect(checkSsnit({ ...input, shown: "13" })).toMatchObject({ value: "1 month missing" });
    expect(checkSsnit({ ...input, shown: "14", total: "" })).toMatchObject({ tone: "good" });
    expect(checkSsnit({ ...input, shown: "0" })?.value).toBe("14 months missing");
  });
  it("turns relief into tax saved, not into the relief itself", () => {
    // 5,000 gross leaves 4,725 taxable, in the 25% band. 3,000 relief is 250 a month.
    const relief = { pay: "5000", family: "yes", children: "3", elders: "0", age: "no", training: "no" };
    expect(checkRelief(relief)).toMatchObject({ value: "₵750.00", tone: "look" });
    expect(checkRelief({ ...relief, pay: "500" })).toMatchObject({ value: "₵0.00", note: expect.stringContaining("no income tax") });
    expect(checkRelief({ ...relief, family: "no", children: "0" })?.note).toContain("None of these");
    expect(checkRelief({ ...relief, age: "" })).toBeNull();
  });
  it("applies the right protection limit", () => {
    expect(checkProtection({ type: "bank", amount: "6250" })).toMatchObject({ value: "₵6,250.00", tone: "good" });
    expect(checkProtection({ type: "bank", amount: "8000" })).toMatchObject({ value: "₵6,250.00", tone: "look" });
    expect(checkProtection({ type: "sdi", amount: "8000" })?.rows[1].value).toBe("₵6,750.00");
  });
  it("works out a Treasury bill", () => {
    expect(checkTbill({ amount: "1000", days: "91", rate: "4.8256" })?.value).toBe("₵1,012.03");
    expect(checkTbill({ amount: "1000", days: "", rate: "4.8" })).toBeNull();
  });
  it("stops a loan from an unlisted lender, whatever it costs", () => {
    const loan = { received: "450", repay: "585", days: "30", listed: "yes", shown: "yes", bundled: "no" };
    expect(checkLoan(loan)).toMatchObject({ tone: "good", rows: expect.arrayContaining([{ label: "Same cost over 30 days", value: "30.0%" }]) });
    expect(checkLoan({ ...loan, listed: "no" })).toMatchObject({ tone: "stop", value: "Don’t take it yet" });
    expect(checkLoan({ ...loan, listed: "unsure" })?.tone).toBe("stop");
    expect(checkLoan({ ...loan, repay: "400" })?.value).toBe("Repayment is too low");
  });
  it("writes a fraud report with blanks for what is not known", () => {
    const report = checkFraudReport({ provider: "mtn", amount: "350", when: "30 December, 2 pm" })!;
    expect(report.message).toContain("Account: MTN MoMo\nAmount: ₵350.00\nWhen: 30 December, 2 pm");
    expect(report.message).toContain("Transaction ID: [from the SMS");
    expect(checkFraudReport({ provider: "mtn", amount: "350", when: "" })).toBeNull();
  });
  it("explains what it could not read", () => {
    expect(fieldError({ id: "a", label: "", kind: "amount" }, "abc")).toBeDefined();
    expect(fieldError({ id: "a", label: "", kind: "amount" }, "")).toBeUndefined();
    expect(fieldError({ id: "a", label: "", kind: "percent" }, "140")).toBeDefined();
  });
});
