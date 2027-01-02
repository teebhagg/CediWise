import type { ContentSource } from "@/types/literacy";
import {
  checkFraudReport, checkLoan, checkPayslip, checkProtection, checkRelief, checkSsnit, checkTbill,
  type CheckField, type CheckInputs, type CheckResult,
} from "@/utils/learningPathChecks";

/**
 * A learning path helps someone finish one real money task: know the rule, check their own
 * case, do it through the official channel, then record what happened. Modules teach topics.
 *
 * Every fact and task that relies on a rule names its source. All were read on SOURCES_CHECKED.
 * The research behind them is in docs/research/LEARNING_PATHS_RESEARCH.md.
 */
export const SOURCES_CHECKED = "2026-12-31";

export type PathStepId = "know" | "check" | "do" | "result";
export type PathFact = { text: string; source: ContentSource };
export type PathTask = { id: string; text: string; source?: ContentSource; call?: { label: string; number: string } };
export type PathOutcome = {
  id: string;
  label: string;
  title: string;
  advice: string;
  /** Ends the path. Anything else stays open until the next answer. */
  done: boolean;
  /** Days until the app asks again. */
  followUpDays?: number;
};
export type LearningPath = {
  id: string;
  group: "pay" | "savings" | "safety";
  icon: "receipt" | "shield" | "percent" | "landmark" | "trending" | "hand-coins" | "siren";
  title: string;
  description: string;
  order: PathStepId[];
  bring?: string[];
  facts: PathFact[];
  check: { title: string; intro: string; fields: CheckField[]; run: (inputs: CheckInputs) => CheckResult | null };
  tasks: PathTask[];
  question: string;
  outcomes: PathOutcome[];
  lessonId?: string;
};

const S = {
  paye: { label: "GRA, Pay As You Earn", url: "https://gra.gov.gh/domestic-tax/tax-types/paye/" },
  relief: { label: "GRA, Personal Tax Relief", url: "https://gra.gov.gh/domestic-tax/personal-tax-relief/" },
  reliefForm: { label: "GRA, Tax Relief Application Form", url: "https://gra.gov.gh/wp-content/uploads/2020/09/Tax-Relief-Application-Form.pdf" },
  refunds: { label: "GRA, Refunds", url: "https://gra.gov.gh/domestic-tax/refunds/" },
  ssnitMember: { label: "SSNIT, Become a Member", url: "https://www.ssnit.org.gh/become-a-member/" },
  ssnitEmployer: { label: "SSNIT, Become an Employer", url: "https://www.ssnit.org.gh/become-an-employer/" },
  ssnitPension: { label: "SSNIT, Old Age Benefit", url: "https://www.ssnit.org.gh/old-age-benefit/" },
  ssnitPortal: { label: "SSNIT, Self Service Portal", url: "https://portal.ssnit.org.gh/" },
  gdpcCover: { label: "Ghana Deposit Protection Corporation, Deposit Coverage", url: "https://www.gdpc.gov.gh/site/deposit-insurance/deposit-coverage" },
  gdpcFaq: { label: "Ghana Deposit Protection Corporation, FAQs", url: "https://www.gdpc.gov.gh/site/faqs" },
  bogRegister: { label: "Bank of Ghana, All Registered Institutions", url: "https://www.bog.gov.gh/supervision-regulation/all-institutions/" },
  bogApps: { label: "Bank of Ghana, Approved Digital Credit Products", url: "https://www.bog.gov.gh/supervision-regulation/all-institutions/approved-digital-credit-products-and-applications/" },
  bogDirective: { label: "Bank of Ghana, Digital Credit Directive 2025", url: "https://www.bog.gov.gh/notice/directive-for-digital-credit-services-providers-in-ghana/" },
  bogNotice36: { label: "Bank of Ghana, Notice 36 of 2026", url: "https://www.bog.gov.gh/wp-content/uploads/2026/10/Notice-No.36-BOG-SEC-GOV-2026-Notice-UNLICENSED-DIGITAL-CREDIT-SERVICES-PROVIDERS.pdf" },
  bogCredit: { label: "Bank of Ghana, Credit Reporting Activity 2022", url: "https://www.bog.gov.gh/wp-content/uploads/2023/10/Credit-Reporting-Activity-Report-2022.pdf" },
  bogComplaints: { label: "Bank of Ghana, Complaints Procedures", url: "https://www.bog.gov.gh/supervision-regulation/complaints-procedures/" },
  bogFraud: { label: "Bank of Ghana, 2025 Fraud Report", url: "https://www.bog.gov.gh/wp-content/uploads/2026/07/FRAUD-REPORT-2025.pdf" },
  bogRates: { label: "Bank of Ghana, Treasury Bill Rates", url: "https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates/" },
  bogAuctions: { label: "Bank of Ghana, Weekly Auction Results", url: "https://www.bog.gov.gh/gog_auction_results/" },
  databank: { label: "Databank, Bank of Ghana Treasury Securities", url: "https://www.databankgroup.com/bank-of-ghana-treasury-securities/" },
  csa: { label: "Cyber Security Authority, Report", url: "https://csa.gov.gh/report" },
  mtn: { label: "MTN Ghana, MoMo", url: "https://mtn.com.gh/momo/" },
} satisfies Record<string, ContentSource>;

const YES_NO = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }];
const USUAL_ORDER: PathStepId[] = ["know", "check", "do", "result"];

export const PATH_GROUPS: { id: LearningPath["group"]; title: string }[] = [
  { id: "pay", title: "Your pay" },
  { id: "savings", title: "Your savings" },
  { id: "safety", title: "Loans and fraud" },
];

export const LEARNING_PATHS: LearningPath[] = [
  {
    id: "payslip", group: "pay", icon: "receipt", order: USUAL_ORDER, lessonId: "mod02-tax-02",
    title: "Check your payslip",
    description: "See if the right tax and SSNIT came out of your pay.",
    facts: [
      { text: "5.5% of your basic salary goes to your pension. Your employer adds 13% on top, from its own money.", source: S.ssnitEmployer },
      { text: "Income tax is worked out after SSNIT. The first ₵588 a month is free of tax, and the rate then rises in steps from 5% to 35%.", source: S.paye },
      { text: "These steps started on 1 September 2026. They are for people who live in Ghana. Non-residents pay a flat 25%.", source: S.paye },
    ],
    check: {
      title: "Copy four lines from your payslip",
      intro: "Use a normal month, without a bonus or back pay.",
      fields: [
        { id: "gross", label: "Gross pay", kind: "amount" },
        { id: "basic", label: "Basic salary", kind: "amount" },
        { id: "ssnit", label: "SSNIT taken", kind: "amount" },
        { id: "paye", label: "Income tax (PAYE) taken", kind: "amount" },
      ],
      run: checkPayslip,
    },
    bring: ["The payslip you checked", "Last month’s payslip, to compare"],
    tasks: [
      { id: "ask", text: "Send your question to HR or whoever runs payroll. Ask for the working, not just the total." },
      { id: "relief", text: "Ask if any tax relief is already included in your pay.", source: S.relief },
      { id: "next", text: "Look at your next payslip to see if it changed." },
    ],
    question: "What did you find out?",
    outcomes: [
      { id: "right", label: "It was right all along", title: "Your payslip is right", advice: "Check again when your salary or the tax rates change.", done: true },
      { id: "fixed", label: "They corrected it", title: "Corrected", advice: "Keep both payslips. If too much tax was paid, you can ask GRA for a refund within three years.", done: true },
      { id: "waiting", label: "I’m waiting for an answer", title: "Waiting for an answer", advice: "Two weeks is enough time for payroll to explain one payslip.", done: false, followUpDays: 14 },
      { id: "refused", label: "They won’t explain it", title: "Take it further", advice: "Call GRA free on 0800 900 110 about the tax. For SSNIT, open “Check your SSNIT is paid”.", done: false, followUpDays: 14 },
    ],
  },
  {
    id: "ssnit", group: "pay", icon: "shield", order: USUAL_ORDER, lessonId: "mod06-retirement-01",
    title: "Check your SSNIT is paid",
    description: "Find missing months while you can still get them fixed.",
    facts: [
      { text: "Your employer must send your contribution within 14 days after the month ends.", source: S.ssnitEmployer },
      { text: "Every worker counts from the first month, including contract, casual and probation staff.", source: S.ssnitMember },
      { text: "You need at least 180 months, which is 15 years, for a full pension at 60. Missing months push that back.", source: S.ssnitPension },
      { text: "At 180 months the pension is 37.5% of the average of your three best years. Each extra year adds 1.125%, up to 60%.", source: S.ssnitPension },
    ],
    check: {
      title: "Compare your months",
      intro: "Open your statement on the SSNIT portal first, then fill this in.",
      fields: [
        { id: "worked", label: "Months worked for this employer", kind: "whole" },
        { id: "shown", label: "Months SSNIT shows for them", kind: "whole" },
        { id: "basic", label: "Your basic salary each month", kind: "amount" },
        { id: "total", label: "All months on your statement (optional)", kind: "whole", optional: true },
      ],
      run: checkSsnit,
    },
    bring: ["Ghana Card", "Payslips for the exact months missing", "Your employer’s full name, address and phone number"],
    tasks: [
      { id: "portal", text: "Sign in to the SSNIT portal and open your statement.", source: S.ssnitPortal },
      { id: "employer", text: "Ask your employer for proof that the missing months were paid." },
      { id: "report", text: "Still missing? Email contactcentre@ssnit.org.gh or WhatsApp 050 000 3050. SSNIT says workers have a duty to report it.", source: S.ssnitMember },
    ],
    question: "Where do things stand?",
    outcomes: [
      { id: "complete", label: "All my months are there", title: "Your record is complete", advice: "Look again every six months, and whenever you change jobs.", done: true },
      { id: "fixed", label: "The missing months were paid", title: "Missing months paid", advice: "Save a copy of the new statement with your payslips.", done: true },
      { id: "employer", label: "My employer is sorting it out", title: "With your employer", advice: "Look at your statement again after the next payment date before you accept that it’s fixed.", done: false, followUpDays: 30 },
      { id: "reported", label: "I reported it to SSNIT", title: "Reported to SSNIT", advice: "Keep the date and any reference number. Ask for an update if you hear nothing.", done: false, followUpDays: 30 },
    ],
  },
  {
    id: "tax-relief", group: "pay", icon: "percent", order: USUAL_ORDER, lessonId: "mod02-tax-01",
    title: "Claim your tax relief",
    description: "Pay less income tax for your children, family or studies.",
    facts: [
      { text: "₵1,200 a year if you support a husband or wife, or at least two children.", source: S.relief },
      { text: "₵600 a year for each child whose school fees you pay, for up to three children. Only one parent can claim for each child.", source: S.relief },
      { text: "₵1,000 a year for each relative aged 60 or over you look after, for up to two. It does not cover your spouse or child.", source: S.relief },
      { text: "₵2,000 a year for training that updates your job skills, and ₵1,500 if you are 60 or over.", source: S.relief },
      { text: "Disabled workers can get relief of 25% of their pay, and a mortgage on your main home can count too. Ask GRA about these.", source: S.relief },
    ],
    check: {
      title: "See what it is worth to you",
      intro: "Answer for this year.",
      fields: [
        { id: "pay", label: "Gross pay each month", kind: "amount" },
        { id: "family", label: "Do you support a spouse, or at least two children?", kind: "choice", options: YES_NO },
        { id: "children", label: "Children whose school fees you pay", kind: "choice", options: [
          { value: "0", label: "None" }, { value: "1", label: "1" }, { value: "2", label: "2" }, { value: "3", label: "3 or more" },
        ] },
        { id: "elders", label: "Relatives aged 60 or over you look after", kind: "choice", options: [
          { value: "0", label: "None" }, { value: "1", label: "1" }, { value: "2", label: "2 or more" },
        ] },
        { id: "age", label: "Are you 60 or over?", kind: "choice", options: YES_NO },
        { id: "training", label: "Are you paying for job training?", kind: "choice", options: YES_NO },
      ],
      run: checkRelief,
    },
    bring: ["A photo of yourself, if it is your first time", "Your SSNIT and tax numbers", "Each child’s name, date of birth and school"],
    tasks: [
      { id: "form", text: "Download the relief form, or get one from any GRA Domestic Tax office.", source: S.reliefForm },
      { id: "employer", text: "Fill it in with your employer. The form is completed by the employer if your job is your only income, and you both sign it.", source: S.reliefForm },
      { id: "other", text: "The form has no space for training or older relatives. Ask GRA how to add them: call free on 0800 900 110.", source: S.relief, call: { label: "Call GRA free", number: "0800900110" } },
      { id: "submit", text: "Hand it in, and keep a stamped or dated copy." },
    ],
    question: "How far did you get?",
    outcomes: [
      { id: "working", label: "My tax went down", title: "Relief is working", advice: "The form is for one year. Tell your employer when your family details change.", done: true },
      { id: "submitted", label: "I handed in the form", title: "Form handed in", advice: "Compare the income tax on your next payslip with this month’s.", done: false, followUpDays: 35 },
      { id: "no", label: "I don’t qualify", title: "Not this year", advice: "Look again after a birth, a marriage, a new school year or when a parent turns 60.", done: true },
      { id: "paid", label: "I overpaid in past years", title: "Ask for a refund", advice: "GRA takes refund applications for up to three years, and should decide within 60 days.", done: false, followUpDays: 60 },
    ],
  },
  {
    id: "protected-savings", group: "savings", icon: "landmark", order: USUAL_ORDER, lessonId: "mod01-savings-01",
    title: "Check your savings are protected",
    description: "Know what you would get back if a bank failed.",
    facts: [
      { text: "At a bank, up to ₵6,250 of your deposits is protected.", source: S.gdpcCover },
      { text: "At a savings and loans, microfinance or rural bank, the limit is ₵1,250.", source: S.gdpcCover },
      { text: "Your accounts at one institution are added together, with interest. Any loan you are late on is taken off.", source: S.gdpcFaq },
      { text: "Anything above the limit has to come from the receiver, who sells what the failed institution owned.", source: S.gdpcCover },
    ],
    check: {
      title: "Check one institution at a time",
      intro: "Add up every account you have there.",
      fields: [
        { id: "type", label: "What kind of institution is it?", kind: "choice", options: [
          { value: "bank", label: "Bank" }, { value: "sdi", label: "Savings and loans, microfinance or rural bank" },
        ] },
        { id: "amount", label: "Total you have there", kind: "amount" },
      ],
      run: checkProtection,
    },
    tasks: [
      { id: "register", text: "Find your institution on the Bank of Ghana’s list. If it isn’t there, don’t add more money.", source: S.bogRegister },
      { id: "type", text: "Note which list it is on. That tells you which limit applies." },
      { id: "decide", text: "Decide how much you are happy to keep above the limit, and why." },
    ],
    question: "What did you find?",
    outcomes: [
      { id: "within", label: "Licensed, and within the limit", title: "Your savings are protected", advice: "Check again when your balance passes the limit.", done: true },
      { id: "above", label: "Licensed, but above the limit", title: "You know what is above the limit", advice: "Many people keep more than the limit in a bank they trust. The point is to choose it knowingly.", done: true },
      { id: "missing", label: "I can’t find it on the list", title: "Not on the list", advice: "Call the Bank of Ghana on 059 397 4486 and ask before you pay in again.", done: false, followUpDays: 7 },
    ],
  },
  {
    id: "treasury-bill", group: "savings", icon: "trending", order: USUAL_ORDER, lessonId: "mod03-invest-02",
    title: "Buy your first Treasury bill",
    description: "Lend to the government for a set time, for a set rate.",
    facts: [
      { text: "You choose 91, 182 or 364 days, and the government sells new bills every week.", source: S.bogAuctions },
      { text: "On 28 December 2026 the yearly rates were 4.83% for 91 days, 6.09% for 182 days and 9.98% for 364 days. They change every week.", source: S.bogRates },
      { text: "The smallest amount depends on who you buy from. Databank, a broker, asks for ₵500, and you don’t need a bank account.", source: S.databank },
      { text: "You can ask for your money before the end date. Ask what you would lose first.", source: S.databank },
    ],
    check: {
      title: "See what you would get back",
      intro: "Use the latest interest rate from the Bank of Ghana, not the discount rate.",
      fields: [
        { id: "amount", label: "How much would you put in?", kind: "amount" },
        { id: "days", label: "For how long?", kind: "choice", options: [
          { value: "91", label: "91 days" }, { value: "182", label: "182 days" }, { value: "364", label: "364 days" },
        ] },
        { id: "rate", label: "Interest rate for a year (%)", kind: "percent" },
      ],
      run: checkTbill,
    },
    bring: ["A photo ID. Ask which ones they accept", "Two passport photos, if you use a broker"],
    tasks: [
      { id: "rate", text: "Look up this week’s rate.", source: S.bogRates },
      { id: "ask", text: "Ask your bank or a broker four things: the smallest amount, every charge, the cost of leaving early, and what happens at the end date." },
      { id: "end", text: "Say in writing if you want the money back or bought again at the end. Databank needs seven working days’ notice.", source: S.databank },
      { id: "proof", text: "Keep the confirmation with the amount, rate and end date." },
    ],
    question: "What did you decide?",
    outcomes: [
      { id: "bought", label: "I bought one", title: "You own a Treasury bill", advice: "Put the end date in your calendar, two weeks early, so you can decide what happens next.", done: true },
      { id: "asked", label: "I’m still comparing", title: "Still comparing", advice: "Rates change weekly. Look up the new one before you decide.", done: false, followUpDays: 7 },
      { id: "later", label: "Not for me right now", title: "Not right now", advice: "Money you may need soon, like an emergency fund, is better where you can reach it.", done: true },
    ],
  },
  {
    id: "safe-loan", group: "safety", icon: "hand-coins", order: USUAL_ORDER, lessonId: "mod08-credit-01",
    title: "Check a loan before you take it",
    description: "Find the real cost, and spot lenders to avoid.",
    facts: [
      { text: "Loan apps need a Bank of Ghana licence. On 6 October 2026 the Bank named 20 apps working without one.", source: S.bogNotice36 },
      { text: "Before you accept, a digital lender must show the amount, the interest, every fee, the total cost and the due date.", source: S.bogDirective },
      { text: "Interest on these loans must not be compounded, so you should never pay interest on interest.", source: S.bogDirective },
      { text: "A digital lender may not threaten you, shame you on social media, or call or message your contacts without permission.", source: S.bogDirective },
    ],
    check: {
      title: "Check this loan",
      intro: "Use the amount that will reach you, after any fee is taken off.",
      fields: [
        { id: "received", label: "Amount you will receive", kind: "amount" },
        { id: "repay", label: "Total you must pay back", kind: "amount" },
        { id: "days", label: "Days until it is due", kind: "whole" },
        { id: "listed", label: "Is the lender on the Bank of Ghana’s list?", kind: "choice", options: [...YES_NO, { value: "unsure", label: "Not checked" }] },
        { id: "shown", label: "Has it shown you the total cost and due date?", kind: "choice", options: YES_NO },
        { id: "bundled", label: "Must you buy something else to get it?", kind: "choice", options: YES_NO },
      ],
      run: checkLoan,
    },
    tasks: [
      { id: "list", text: "Look for the app and the company behind it on the Bank of Ghana’s approved list.", source: S.bogApps },
      { id: "save", text: "Take a screenshot of the full cost and due date before you accept." },
      { id: "report", text: "Ask for your credit report. The law gives you one free each year from a credit bureau.", source: S.bogCredit },
      { id: "compare", text: "Get one more price, from your bank, credit union or employer." },
    ],
    question: "What did you do?",
    outcomes: [
      { id: "avoided", label: "I didn’t take it", title: "You walked away", advice: "If the lender has no licence, tell the Bank of Ghana at digitalcredit@bog.gov.gh.", done: true },
      { id: "cheaper", label: "I found something cheaper", title: "You found a better price", advice: "Add the loan to Debt in this app so the due date doesn’t surprise you.", done: true },
      { id: "took", label: "I took it", title: "You know what it costs", advice: "Add it to Debt in this app. A digital lender must answer a complaint within 20 days.", done: true },
      { id: "harassed", label: "A lender is harassing me", title: "Save the evidence", advice: "Keep messages and call logs. Complain to the lender, then to the Bank of Ghana on 059 397 4486.", done: false, followUpDays: 20 },
    ],
  },
  {
    id: "momo-fraud", group: "safety", icon: "siren", order: ["do", "check", "know", "result"], lessonId: "mod07-fraud-04",
    title: "Act fast on MoMo fraud",
    description: "Money gone? Start here and follow it in order.",
    facts: [
      { text: "Payment companies reported 24,124 fraud cases in 2025, up 54% in a year. ₵37 million was at risk.", source: S.bogFraud },
      { text: "Your provider must hear from you first. The Bank of Ghana takes a complaint after that.", source: S.bogComplaints },
      { text: "You can reach the Cyber Security Authority on 292 by call or text.", source: S.csa },
    ],
    check: {
      title: "Write your report once",
      intro: "Fill in what you know. Never include your PIN or a code.",
      fields: [
        { id: "provider", label: "Where was the money?", kind: "choice", options: [
          { value: "mtn", label: "MTN MoMo" }, { value: "telecel", label: "Telecel Cash" }, { value: "at", label: "AT Money" }, { value: "bank", label: "Bank" },
        ] },
        { id: "amount", label: "How much was taken?", kind: "amount" },
        { id: "when", label: "When did it happen?", kind: "text", placeholder: "30 December, about 2 pm" },
        { id: "to", label: "Number or name it went to (optional)", kind: "text", placeholder: "024 000 0000", optional: true },
        { id: "reference", label: "Transaction ID (optional)", kind: "text", placeholder: "From the SMS", optional: true },
      ],
      run: checkFraudReport,
    },
    bring: ["The SMS for the transaction", "The number that called or texted you", "Your Ghana Card"],
    tasks: [
      { id: "provider", text: "Call your provider now and ask them to hold the money. MTN is free on 100. For others, use the number on their official website or your bank card.", source: S.mtn, call: { label: "Call MTN on 100", number: "100" } },
      { id: "pin", text: "Change your PIN. Do it yourself from the menu, never with a caller on the line." },
      { id: "csa", text: "Call or text 292, or WhatsApp 050 160 3111.", source: S.csa, call: { label: "Call 292", number: "292" } },
      { id: "reference", text: "Write down the name, time and reference number from each call." },
      { id: "bog", text: "No answer from your provider? Complain to the Bank of Ghana: 059 397 4486 or complaints.office@bog.gov.gh.", source: S.bogComplaints, call: { label: "Call the Bank of Ghana", number: "0593974486" } },
    ],
    question: "What happened to the money?",
    outcomes: [
      { id: "back", label: "I got it back", title: "Money returned", advice: "Tell the people close to you how it happened, so they know the trick.", done: true },
      { id: "waiting", label: "I’m waiting to hear", title: "Waiting to hear", advice: "Call again with your reference number. If your provider doesn’t help, go to the Bank of Ghana.", done: false, followUpDays: 3 },
      { id: "lost", label: "They can’t get it back", title: "Not recovered", advice: "Ask for that answer in writing and send it to the Bank of Ghana. Beware of anyone who offers to recover it for a fee.", done: false, followUpDays: 14 },
      { id: "ready", label: "Nothing happened, I’m preparing", title: "You’re ready", advice: "Save 292 and your provider’s number in your phone now.", done: true },
    ],
  },
];

/** Links and reminders from before the paths were rebuilt. */
const RENAMED: Record<string, string> = { "understand-payslip": "payslip", "manage-debt": "safe-loan" };

export function getLearningPath(id: string | undefined) {
  const current = id ? RENAMED[id] ?? id : undefined;
  return LEARNING_PATHS.find((path) => path.id === current) ?? null;
}

const STEP_TITLES: Record<PathStepId, string> = {
  know: "Know the rule", check: "Check yours", do: "Do it", result: "Record what happened",
};

export function getStepTitle(path: LearningPath, step: PathStepId) {
  if (path.id === "momo-fraud" && step === "do") return "Do this now";
  if (path.id === "momo-fraud" && step === "check") return "Write your report";
  return STEP_TITLES[step];
}

export const isPathStep = (value: string | undefined): value is PathStepId => value !== undefined && value in STEP_TITLES;
