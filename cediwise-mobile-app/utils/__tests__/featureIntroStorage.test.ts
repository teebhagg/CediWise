import { featureIntroSeenKey } from "@/utils/featureIntroStorage";
import { FEATURE_INTROS } from "@/constants/featureIntros";

describe("feature intro content and keys", () => {
  it("keys are per feature and per account", () => {
    expect(featureIntroSeenKey("debt", "u1")).not.toBe(featureIntroSeenKey("debt", "u2"));
    expect(featureIntroSeenKey("debt", "u1")).not.toBe(featureIntroSeenKey("savings-vault", "u1"));
  });

  it("every guide has a title, a summary, at least one step, and a note", () => {
    for (const intro of Object.values(FEATURE_INTROS)) {
      expect(intro.title.length).toBeGreaterThan(0);
      expect(intro.what.length).toBeGreaterThan(20);
      expect(intro.steps.length).toBeGreaterThan(0);
      expect(intro.note.length).toBeGreaterThan(0);
    }
  });
});
