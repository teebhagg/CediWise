import { getPlainLanguageErrorDescription } from "../plainLanguageErrors";

describe("plain-language error descriptions", () => {
  it("replaces raw network exceptions with a concise next step", () => {
    expect(getPlainLanguageErrorDescription(
      "fetch failed: UnexpectedException: Could not connect to the server. (at ExpoModulesCore/Promise.swift:56)",
    )).toBe("Couldn't connect to CediWise. Check your connection and try again.");
  });

  it("hides internal Auth database errors behind a clear sign-in message", () => {
    expect(getPlainLanguageErrorDescription("Database error finding user"))
      .toBe("We couldn't send your sign-in code right now. Please try again in a moment.");
  });

  it("keeps useful non-network error descriptions", () => {
    expect(getPlainLanguageErrorDescription("This expense changed elsewhere."))
      .toBe("This expense changed elsewhere.");
  });

  it("leaves missing descriptions missing", () => {
    expect(getPlainLanguageErrorDescription(undefined)).toBeUndefined();
  });
});

describe("common failures get a next step", () => {
  it.each([
    ["Edge Function returned a non-2xx status code", /problem on our side/],
    ["JWT expired", /Sign in again/],
    ["Token has expired or is invalid", /code is wrong/],
    ["new row violates row-level security policy for table \"debts\"", /can't do that/],
    ["duplicate key value violates unique constraint", /already saved/],
    ["email rate limit exceeded", /Wait a minute/],
  ])("%s", (raw, plain) => {
    expect(getPlainLanguageErrorDescription(raw)).toMatch(plain);
  });

  it("leaves money amounts alone", () => {
    const text = "You can spend up to GHS 500.00 more.";
    expect(getPlainLanguageErrorDescription(text)).toBe(text);
  });
});
