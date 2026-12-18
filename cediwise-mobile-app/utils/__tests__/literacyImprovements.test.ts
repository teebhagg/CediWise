import { getQuizTrend } from "@/utils/quizTrend";
import { getLearningPath, LEARNING_PATHS } from "@/constants/learningPaths";
import { LESSON_MAP } from "@/constants/lessons";

describe("financial literacy improvements", () => {
  it("reports retake changes in percentage points, including ties", () => {
    expect(getQuizTrend(0.6, 0.8)).toEqual({ direction: "higher", points: 20 });
    expect(getQuizTrend(0.8, 0.6)).toEqual({ direction: "lower", points: 20 });
    expect(getQuizTrend(0.8, 0.8)).toEqual({ direction: "same", points: 0 });
  });

  it("keeps every optional path linked to existing lesson IDs and valid routes", () => {
    const calculators = new Set(["budget-builder-v1", "savings-goal-v1", "paye-ssnit-v1", "loan-amortization-v1", "tbill-simulator-v1", "cash-flow-v1"]);
    for (const path of LEARNING_PATHS) {
      expect(path.steps.length).toBeGreaterThan(0);
      for (const step of path.steps) {
        if (step.type === "lesson") expect(LESSON_MAP[step.id]).toBeDefined();
        else expect(calculators.has(step.id)).toBe(true);
      }
    }
    expect(getLearningPath("unknown-path")).toBeNull();
  });
});
