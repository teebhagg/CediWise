import { BUDGET_TEMPLATES } from "../budgetTemplates";
import { resolveBudgetSplit } from "../resolveBudgetSplit";

const computed = { needsPct: 0.4, wantsPct: 0.2, savingsPct: 0.4 };
const ai = { needsPct: 0.55, wantsPct: 0.25, savingsPct: 0.2 };

describe("resolveBudgetSplit", () => {
  it("uses the AI split over the template and the engine", () => {
    expect(resolveBudgetSplit(ai, BUDGET_TEMPLATES.balanced, computed)).toEqual(ai);
  });

  it("uses a named template when there is no AI split", () => {
    expect(resolveBudgetSplit(null, BUDGET_TEMPLATES.balanced, computed)).toEqual({
      needsPct: 0.5,
      wantsPct: 0.3,
      savingsPct: 0.2,
    });
  });

  it("uses the engine split for Smart Split", () => {
    expect(resolveBudgetSplit(null, BUDGET_TEMPLATES.smart, computed)).toEqual(computed);
  });

  it("uses a user-edited split ahead of AI, template, and engine suggestions", () => {
    const custom = { needsPct: 0.45, wantsPct: 0.35, savingsPct: 0.2 };
    expect(resolveBudgetSplit(ai, BUDGET_TEMPLATES.balanced, computed, custom)).toEqual(custom);
  });
});
