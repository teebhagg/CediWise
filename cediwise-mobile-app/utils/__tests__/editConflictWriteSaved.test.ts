import { confirmConflictWriteSaved } from "../editConflictResolution";

describe("confirmConflictWriteSaved", () => {
  it("passes a confirmed save through", () => {
    expect(confirmConflictWriteSaved({ saved: true })).toEqual({ saved: true });
  });

  it("passes a reported sync error through so the conflict stays visible", () => {
    expect(confirmConflictWriteSaved({ syncError: "Couldn't save. Try again.", retryable: false }))
      .toEqual({ syncError: "Couldn't save. Try again.", retryable: false });
  });

  it("refuses an empty result instead of treating it as saved", () => {
    expect(() => confirmConflictWriteSaved(undefined)).toThrow("Your change was not saved. Try again.");
    expect(() => confirmConflictWriteSaved(undefined as unknown as void)).toThrow("Your change was not saved. Try again.");
  });
});
