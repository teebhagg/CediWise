import { ONBOARDING_CONTINUING_END_KEYS, ONBOARDING_END_STEP_KEYS } from "@/constants/tourSteps";

describe("tour continuing ends", () => {
  it("Home's last card hands off to Budget, so it is a continuing end", () => {
    expect(ONBOARDING_CONTINUING_END_KEYS.has("state2-home-activities")).toBe(true);
  });

  it("continuing ends are a subset of end steps", () => {
    for (const key of ONBOARDING_CONTINUING_END_KEYS) {
      expect(ONBOARDING_END_STEP_KEYS.has(key)).toBe(true);
    }
  });

  it("the final Budget step is not a continuing end, so it still says Finish", () => {
    expect(ONBOARDING_CONTINUING_END_KEYS.has("state2-budget-expenses")).toBe(false);
  });
});
