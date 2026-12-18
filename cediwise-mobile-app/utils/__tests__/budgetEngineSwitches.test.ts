import { modeAfterSwitch, resolveEngineMode } from "../budgetEngine";

describe("modeAfterSwitch", () => {
  it("turns automatic saving on and off without losing suggestions", () => {
    expect(modeAfterSwitch("recommend_only", "autoSave", true)).toBe("auto_apply_safe_rules");
    expect(modeAfterSwitch("manual_off", "autoSave", true)).toBe("auto_apply_safe_rules");
    expect(modeAfterSwitch("auto_apply_safe_rules", "autoSave", false)).toBe("recommend_only");
  });
  it("stops automatic saving when suggestions are turned off", () => {
    expect(modeAfterSwitch("auto_apply_safe_rules", "suggestions", false)).toBe("manual_off");
    expect(modeAfterSwitch("manual_off", "suggestions", true)).toBe("recommend_only");
  });
});

describe("resolveEngineMode", () => {
  it("uses the account's choice on a fresh install", () => {
    expect(resolveEngineMode("manual_off", undefined, false)).toEqual({ mode: "manual_off", backfill: null });
  });
  it("keeps a change that has not uploaded yet", () => {
    expect(resolveEngineMode("auto_apply_safe_rules", "recommend_only", true)).toEqual({ mode: "recommend_only", backfill: null });
  });
  it("uploads an older phone-only choice once the account has none", () => {
    expect(resolveEngineMode(undefined, "recommend_only", false)).toEqual({ mode: "recommend_only", backfill: "recommend_only" });
    expect(resolveEngineMode(undefined, undefined, false)).toEqual({ mode: "auto_apply_safe_rules", backfill: null });
  });
});
