import { EDIT_CONFLICT_ERROR } from "../editConflicts";
import { getConflictResolutionOutcome, runConflictResolutionAction } from "../editConflictResolution";

describe("edit conflict resolution feedback", () => {
  it("marks a successful choice as resolved", () => {
    expect(getConflictResolutionOutcome()).toEqual({ kind: "resolved" });
  });

  it("keeps a newly refused version conflict in the conflict flow", () => {
    expect(getConflictResolutionOutcome({ syncError: EDIT_CONFLICT_ERROR })).toEqual({ kind: "conflict" });
  });

  it("distinguishes a retryable queued write from a terminal failure", () => {
    expect(getConflictResolutionOutcome({ syncError: "Network unavailable", retryable: true })).toEqual({
      kind: "queued", message: "Network unavailable",
    });
    expect(getConflictResolutionOutcome({ syncError: "Constraint rejected", retryable: false })).toEqual({
      kind: "failed", message: "Constraint rejected",
    });
  });

  it.each(["Use mine", "Delete anyway"])("keeps the saved conflict after a failed %s attempt and drops it after retry succeeds", async () => {
    let conflictSaved = true;
    const action = jest.fn()
      .mockResolvedValueOnce({ syncError: "Constraint rejected", retryable: false })
      .mockResolvedValueOnce(undefined);
    const dropSavedConflict = jest.fn(async () => { conflictSaved = false; });
    const onResolved = jest.fn();
    const run = () => runConflictResolutionAction(action, dropSavedConflict, onResolved);

    await expect(run()).resolves.toEqual({ kind: "failed", message: "Constraint rejected" });
    expect(conflictSaved).toBe(true);
    expect(dropSavedConflict).not.toHaveBeenCalled();
    expect(onResolved).toHaveBeenCalledTimes(1);

    await expect(run()).resolves.toEqual({ kind: "resolved" });
    expect(conflictSaved).toBe(false);
    expect(action).toHaveBeenCalledTimes(2);
    expect(dropSavedConflict).toHaveBeenCalledTimes(1);
    expect(onResolved).toHaveBeenCalledTimes(2);
  });

  it("drops a saved conflict only after the replacement is durably queued", async () => {
    let conflictSaved = true;
    const dropSavedConflict = jest.fn(async () => { conflictSaved = false; });
    const outcome = await runConflictResolutionAction(
      async () => ({ syncError: "Network unavailable", retryable: true }),
      dropSavedConflict,
      jest.fn(),
    );

    expect(outcome).toEqual({ kind: "queued", message: "Network unavailable" });
    expect(conflictSaved).toBe(false);
    expect(dropSavedConflict).toHaveBeenCalledTimes(1);
  });

  it("reloads the latest local budget state before retrying a conflict choice", async () => {
    const steps: string[] = [];
    const outcome = await runConflictResolutionAction(
      async () => { steps.push("save"); },
      async () => { steps.push("drop"); },
      () => { steps.push("resolved"); },
      async () => { steps.push("reload"); },
    );

    expect(outcome).toEqual({ kind: "resolved" });
    expect(steps).toEqual(["reload", "save", "drop", "resolved"]);
  });
});
