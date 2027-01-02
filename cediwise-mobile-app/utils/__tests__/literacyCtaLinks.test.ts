import bundledLessons from "@/content/bundledLessons.json";
import { resolveCtaRoute } from "@/utils/literacyCtaRoutes";
import { LESSON_QUIZZES } from "@/constants/quizzes";


describe("lesson links and quizzes", () => {
  it("never sends a feature:// link to the router", () => {
    for (const lesson of Object.values(bundledLessons)) {
      for (const section of lesson.sections as { type: string; destination?: string }[]) {
        if (section.type !== "cta_link" || !section.destination) continue;
        expect(resolveCtaRoute(section.destination) ?? "").not.toMatch(/^feature:/);
      }
    }
    expect(resolveCtaRoute("feature://risk-profiler")).toBeNull();
    expect(resolveCtaRoute("feature://loan-calculator")).toBe("/literacy/calculator/loan-amortization-v1");
  });

  it("keeps quiz questions and options short enough to read on a phone", () => {
    for (const question of Object.values(LESSON_QUIZZES).flat()) {
      expect(question.question.length).toBeLessThanOrEqual(140);
      expect(new Set(question.options).size).toBe(4);
      for (const option of question.options) expect(option.length).toBeLessThanOrEqual(60);
    }
  });
});
