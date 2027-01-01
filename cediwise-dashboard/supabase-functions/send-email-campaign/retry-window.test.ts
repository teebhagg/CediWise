import { describe, expect, it } from "vitest";
import { isPastRetryWindow } from "./retry-window";

const created_at = "2026-12-01T00:00:00.000Z";
const after = (hours: number) => Date.parse(created_at) + hours * 60 * 60 * 1000;

describe("email retry window", () => {
  it.each([
    ["an unknown result after 22 hours", "outcome_unknown", 22, false],
    ["an unknown result after 48 hours", "outcome_unknown", 48, true],
    ["a rejected send after 48 hours", "http_500", 48, false],
    ["a first send after 48 hours", null, 48, false],
  ])("%s", (_label, error_code, hours, expected) => {
    expect(isPastRetryWindow({ error_code, created_at }, after(hours))).toBe(expected);
  });
});
