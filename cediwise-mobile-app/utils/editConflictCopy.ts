export type ConflictCopy = {
  title: string;
  description: string;
  primaryLabel: string;
  secondaryLabel: string;
};

/** Short, plain copy for the "changed elsewhere" dialog. Keep it to a few words per line. */
export function editConflictCopy(input: { deleted: boolean; current: string; yours?: string }): ConflictCopy {
  if (input.deleted) {
    return {
      title: "Changed elsewhere",
      description: `You tried to delete an older version.\nCurrent: ${input.current}\nDelete anyway, or keep the updated version?`,
      primaryLabel: "Yes, delete anyway",
      secondaryLabel: "No, keep it",
    };
  }
  return {
    title: "Changed elsewhere",
    description: `It was updated on another device.\nCurrent: ${input.current}\nYours: ${input.yours ?? ""}\nUse the other device's change or your update?`,
    primaryLabel: "Yes, use my update",
    secondaryLabel: "No, keep the other change",
  };
}
