import { getAISuggestionErrorCategory } from "../aiSuggestionError";

describe("getAISuggestionErrorCategory", () => {
  it.each(["auth_not_configured", "invalid_salary"])(
    "preserves the safe local error code %s",
    (message) => {
      expect(getAISuggestionErrorCategory(new Error(message))).toBe(message);
    },
  );

  it("categorizes aborts without exposing their message", () => {
    const error = new Error("request included personal financial details");
    error.name = "AbortError";

    expect(getAISuggestionErrorCategory(error)).toBe("timeout");
  });

  it("redacts arbitrary error messages and non-Error values", () => {
    expect(getAISuggestionErrorCategory(new Error("user balance is 4500"))).toBe(
      "request_failed",
    );
    expect(getAISuggestionErrorCategory({ message: "private" })).toBe("request_failed");
  });
});
