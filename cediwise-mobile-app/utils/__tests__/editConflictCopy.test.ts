import { editConflictCopy } from "../editConflictCopy";

describe("editConflictCopy", () => {
  it("offers a clear choice between your edit and the current version", () => {
    const copy = editConflictCopy({ deleted: false, current: "₵0.02 · General · A", yours: "₵0.03 · General · B" });
    expect(copy).toEqual({
      title: "Changed elsewhere",
      description: "It was updated on another device.\nCurrent: ₵0.02 · General · A\nYours: ₵0.03 · General · B\nUse the other device's change or your update?",
      primaryLabel: "Yes, use my update",
      secondaryLabel: "No, keep the other change",
    });
  });

  it("explains a refused delete in one short line", () => {
    const copy = editConflictCopy({ deleted: true, current: "₵0.02 · General · A" });
    expect(copy.description).toBe("You tried to delete an older version.\nCurrent: ₵0.02 · General · A\nDelete anyway, or keep the updated version?");
    expect(copy.primaryLabel).toBe("Yes, delete anyway");
    expect(copy.secondaryLabel).toBe("No, keep it");
  });

  it("keeps every line short enough to read at a glance", () => {
    for (const deleted of [true, false]) {
      const copy = editConflictCopy({ deleted, current: "x", yours: "y" });
      expect(copy.title.length).toBeLessThanOrEqual(24);
      copy.description.split("\n").forEach((line) => expect(line.length).toBeLessThanOrEqual(60));
      expect(copy.primaryLabel.startsWith("Yes")).toBe(true);
      expect(copy.secondaryLabel.startsWith("No")).toBe(true);
    }
  });
});
