import { readFileSync } from "node:fs";
import path from "node:path";

import { trialDaysLeft } from "../trialDays";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2026-12-08T12:00:00.000Z");

describe("trialDaysLeft", () => {
  it("counts whole days remaining, rounding a partial day up", () => {
    expect(trialDaysLeft(new Date(now + 25 * DAY).toISOString(), now)).toBe(25);
    expect(trialDaysLeft(new Date(now + DAY / 2).toISOString(), now)).toBe(1);
  });

  it("never goes negative after the trial has ended", () => {
    expect(trialDaysLeft(new Date(now - 3 * DAY).toISOString(), now)).toBe(0);
  });

  it("returns null without a valid end date", () => {
    expect(trialDaysLeft(null, now)).toBeNull();
    expect(trialDaysLeft("not-a-date", now)).toBeNull();
  });
});

describe("onboarding has four steps with the pricing step last", () => {
  it("wires the plans step and keeps save on the last step", () => {
    const vitals = readFileSync(path.join(__dirname, "../../app/vitals/index.tsx"), "utf8");
    expect(vitals).toMatch(/const totalSteps = 4;/);
    expect(vitals).toMatch(/return <StepPlans \/>;/);
    expect(vitals).toMatch(/draft\.step < totalSteps - 1 \?/);
  });
});
