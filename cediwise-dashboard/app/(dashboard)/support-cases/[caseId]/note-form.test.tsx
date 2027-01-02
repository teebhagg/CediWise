import { act, fireEvent, render, screen } from "@testing-library/react";
import { NoteForm } from "./note-form";

const { addSupportCaseNote } = vi.hoisted(() => ({ addSupportCaseNote: vi.fn() }));
vi.mock("@/lib/actions/support-cases", () => ({ addSupportCaseNote }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe("NoteForm", () => {
  it.each([
    ["clears the saved note", null, ""],
    ["keeps text typed while the note was saving", "Second note", "Second note"],
  ])("%s", async (_label, typed, left) => {
    let finish = () => {};
    addSupportCaseNote.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    render(<NoteForm caseId="case-1" />);
    const box = screen.getByLabelText("Add a note");
    fireEvent.change(box, { target: { value: "First note" } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    if (typed) fireEvent.change(box, { target: { value: typed } });
    await act(async () => finish());
    expect(box).toHaveValue(left);
  });
});
