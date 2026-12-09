/** Back must be hidden on every segment's first step, and only there. */
import { ONBOARDING_SEGMENT_FIRST_STEP_KEYS, ONBOARDING_STEP_GROUPS, STEPS_ORDER } from "@/constants/tourSteps";

describe("tour segment first steps", () => {
  it("contains the first step of every segment", () => {
    for (const group of Object.values(ONBOARDING_STEP_GROUPS)) {
      expect(ONBOARDING_SEGMENT_FIRST_STEP_KEYS.has(group.firstStep)).toBe(true);
    }
  });

  it("does not mark mid-segment steps as first", () => {
    const firsts = new Set(Object.values(ONBOARDING_STEP_GROUPS).map((g) => g.firstStep));
    const middle = STEPS_ORDER.filter((key) => !firsts.has(key));
    expect(middle.length).toBeGreaterThan(0);
    for (const key of middle) {
      expect(ONBOARDING_SEGMENT_FIRST_STEP_KEYS.has(key)).toBe(false);
    }
  });

  it("marks the budget segment start (where the audit saw Back) as first", () => {
    expect(ONBOARDING_SEGMENT_FIRST_STEP_KEYS.has("state2-budget-overview")).toBe(true);
    expect(ONBOARDING_SEGMENT_FIRST_STEP_KEYS.has("state2-home-activities")).toBe(false);
  });
});
