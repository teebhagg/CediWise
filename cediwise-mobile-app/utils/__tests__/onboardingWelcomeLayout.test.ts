import { getOnboardingWelcomeHeroHeight } from "../onboardingWelcomeLayout";

describe("getOnboardingWelcomeHeroHeight", () => {
  it("uses the standard hero proportion at the default font scale", () => {
    expect(getOnboardingWelcomeHeroHeight({ screenHeight: 800, fontScale: 1 })).toBe(440);
  });

  it("shrinks the hero as accessibility text grows", () => {
    const normal = getOnboardingWelcomeHeroHeight({ screenHeight: 800, fontScale: 1 });
    const large = getOnboardingWelcomeHeroHeight({ screenHeight: 800, fontScale: 1.5 });

    expect(large).toBe(392);
    expect(large).toBeLessThan(normal);
  });

  it("uses a smaller base on compact screens and still reserves room for text", () => {
    expect(getOnboardingWelcomeHeroHeight({ screenHeight: 600, fontScale: 1 })).toBe(252);
    expect(getOnboardingWelcomeHeroHeight({ screenHeight: 600, fontScale: 2 })).toBe(180);
  });

  it("bounds the hero when font scale or viewport values are unusual", () => {
    expect(getOnboardingWelcomeHeroHeight({ screenHeight: 800, fontScale: 3 })).toBe(296);
    expect(getOnboardingWelcomeHeroHeight({ screenHeight: 800, fontScale: Number.NaN })).toBe(440);
    expect(getOnboardingWelcomeHeroHeight({ screenHeight: 800, fontScale: 0.8 })).toBe(440);
    expect(getOnboardingWelcomeHeroHeight({ screenHeight: 0, fontScale: 2 })).toBe(0);
  });
});
