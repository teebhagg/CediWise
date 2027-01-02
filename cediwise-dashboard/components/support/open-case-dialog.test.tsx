import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OpenCaseDialog } from "./open-case-dialog";

const { createSupportCase, takeSupportCase, addSupportCaseNote, push } = vi.hoisted(() => ({
  createSupportCase: vi.fn(),
  takeSupportCase: vi.fn(),
  addSupportCaseNote: vi.fn(),
  push: vi.fn(),
}));
vi.mock("@/lib/actions/support-cases", () => ({ createSupportCase, takeSupportCase, addSupportCaseNote }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

describe("OpenCaseDialog", () => {
  const onClose = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    takeSupportCase.mockResolvedValue({ success: true });
    addSupportCaseNote.mockResolvedValue({ success: true });
    createSupportCase.mockResolvedValue({ caseId: "case-1" });
    render(<OpenCaseDialog target={{ feedbackId: "feedback-1" }} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/Note for the team/), { target: { value: " Called twice " } });
  });
  const submit = () => fireEvent.click(screen.getByRole("button", { name: "Open case" }));

  it("opens the case, takes it, saves the note and goes to it", async () => {
    submit();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/support-cases/case-1"));
    expect(createSupportCase).toHaveBeenCalledWith(expect.objectContaining({ feedbackId: "feedback-1", userId: null, priority: "normal" }));
    expect(takeSupportCase).toHaveBeenCalledWith(expect.objectContaining({ caseId: "case-1" }));
    expect(addSupportCaseNote).toHaveBeenCalledWith(expect.objectContaining({ caseId: "case-1", body: "Called twice" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("does not offer to open a second case when only the note failed", async () => {
    addSupportCaseNote.mockRejectedValue(new Error("offline"));
    submit();
    expect(await screen.findByText("The case is open, but your note wasn't saved.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open case" })).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("retries with the same key after a lost response", async () => {
    createSupportCase.mockRejectedValueOnce(new Error("Connection interrupted"));
    submit();
    await screen.findByText("Connection interrupted");
    submit();
    await waitFor(() => expect(createSupportCase).toHaveBeenCalledTimes(2));
    expect(createSupportCase.mock.calls[1][0].creationKey).toBe(createSupportCase.mock.calls[0][0].creationKey);
  });
});
