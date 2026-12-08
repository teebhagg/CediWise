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
