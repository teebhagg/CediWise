import { LESSON_MAP } from "@/constants/lessons";

export type LearningPathStep = { type: "lesson" | "calculator"; id: string; title: string };
export type LearningPath = { id: string; title: string; description: string; steps: LearningPathStep[] };

export const LEARNING_PATHS: LearningPath[] = [
  { id: "start-budgeting", title: "Start budgeting", description: "Build a simple plan, then try it with your own numbers.", steps: [
    { type: "lesson", id: "mod01-budgeting-01", title: LESSON_MAP["mod01-budgeting-01"].title },
    { type: "lesson", id: "mod01-budgeting-02", title: LESSON_MAP["mod01-budgeting-02"].title },
    { type: "calculator", id: "budget-builder-v1", title: "Budget builder" },
  ] },
  { id: "understand-payslip", title: "Understand your payslip", description: "Learn the common deductions and estimate PAYE and SSNIT.", steps: [
    { type: "lesson", id: "mod02-tax-01", title: LESSON_MAP["mod02-tax-01"].title },
    { type: "lesson", id: "mod02-tax-02", title: LESSON_MAP["mod02-tax-02"].title },
    { type: "calculator", id: "paye-ssnit-v1", title: "PAYE and SSNIT calculator" },
  ] },
  { id: "manage-debt", title: "Understand borrowing", description: "Compare borrowing costs and explore a repayment estimate.", steps: [
    { type: "lesson", id: "mod08-credit-01", title: LESSON_MAP["mod08-credit-01"].title },
    { type: "lesson", id: "mod08-credit-02", title: LESSON_MAP["mod08-credit-02"].title },
    { type: "calculator", id: "loan-amortization-v1", title: "Loan repayment calculator" },
  ] },
];

export function getLearningPath(id: string | undefined) {
  return LEARNING_PATHS.find((path) => path.id === id) ?? null;
}
