import { toUserFacingMessage } from "../plainErrorMessage";

describe("toUserFacingMessage", () => {
  it("maps network exceptions to the plain connection message", () => {
    expect(toUserFacingMessage(new Error("fetch failed: UnexpectedException: Could not connect to the server.")))
      .toBe("Couldn't connect to CediWise. Check your connection and try again.");
  });

  it("keeps a short domain message", () => {
    expect(toUserFacingMessage(new Error("This expense changed elsewhere.")))
      .toBe("This expense changed elsewhere.");
  });

  it("hides runtime exception text behind the generic message", () => {
    expect(toUserFacingMessage(new TypeError("Cannot read properties of undefined (reading 'id')")))
      .toBe("Something went wrong. Please try again.");
  });

  it("hides stack-like and native file references", () => {
    expect(toUserFacingMessage(new Error("Failed at ExpoModulesCore/Promise.swift:56")))
      .toBe("Something went wrong. Please try again.");
  });

  it("hides database and PostgREST internals", () => {
    expect(toUserFacingMessage(new Error("PGRST003: could not reach the database pool")))
      .toBe("Something went wrong. Please try again.");
  });

  it("treats a pool timeout as a connection problem, not as raw text", () => {
    const message = toUserFacingMessage(new Error("PGRST003: pool timeout"));
    expect(message).toBe("Couldn't connect to CediWise. Check your connection and try again.");
    expect(message).not.toContain("PGRST");
  });

  it("accepts plain strings and uses the fallback for unknown values", () => {
    expect(toUserFacingMessage("Saved on this phone.")).toBe("Saved on this phone.");
    expect(toUserFacingMessage(undefined)).toBe("Something went wrong. Please try again.");
    expect(toUserFacingMessage({ code: 42 })).toBe("Something went wrong. Please try again.");
  });

  it("uses a caller-supplied fallback", () => {
    expect(toUserFacingMessage(new TypeError("x is undefined"), "Couldn't save. Try again."))
      .toBe("Couldn't save. Try again.");
  });

  it("hides server codes and database wording", () => {
    for (const raw of ["provider_state_unverified", 'invalid input syntax for type uuid: "x"']) {
      expect(toUserFacingMessage(raw)).toBe("Something went wrong. Please try again.");
    }
  });

  it("caps long messages", () => {
    const long = `Could not finish the change because ${"the record was busy ".repeat(20)}`;
    expect(toUserFacingMessage(new Error(long)).length).toBeLessThanOrEqual(220);
  });
});
