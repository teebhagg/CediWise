import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SupportCasesTable } from "./support-cases-table";

const { createSupportCase, listSupportCaseEvents, updateSupportCase, push, refresh } = vi.hoisted(() => ({
  createSupportCase: vi.fn(),
  listSupportCaseEvents: vi.fn(),
  updateSupportCase: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/lib/actions/support-cases", () => ({
  createSupportCase,
  listSupportCaseEvents,
  updateSupportCase,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
  useSearchParams: () => new URLSearchParams(),
}));

const CASE_ID = "00000000-0000-0000-0000-000000000333";
const CASE = {
  id: CASE_ID,
  user_id: null,
  feedback_id: null,
  website_report_id: null,
  status: "open" as const,
  priority: "normal" as const,
  assignee_user_id: null,
  reason_code: "support_request" as const,
  created_by: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  closed_at: null,
  linkedUser: null,
  assignee: null,
};

function makeEvents(start: number, length: number) {
  return Array.from({ length }, (_, index) => ({
    id: `00000000-0000-0000-0000-${String(start + index).padStart(12, "0")}`,
    case_id: CASE_ID,
    actor_user_id: null,
    event_type: "updated" as const,
    reason_code: "other" as const,
    old_values: null,
    new_values: { status: `event-${start + index}` },
    created_at: "2026-01-01T00:00:00Z",
    actor: null,
  }));
}

describe("SupportCasesTable", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateSupportCase.mockResolvedValue({ success: true });
  });

  it("loads history in bounded pages and exposes a working disclosure", async () => {
    listSupportCaseEvents
      .mockResolvedValueOnce({ data: makeEvents(1, 50), hasMore: true })
      .mockResolvedValueOnce({ data: makeEvents(51, 1), hasMore: false });

    render(<SupportCasesTable cases={[CASE]} total={1} page={1} perPage={20} assignees={[]} />);
    expect(screen.getByRole("combobox", { name: `Case ${CASE_ID.slice(0, 8)} status` })).toBeInTheDocument();
    const loadButton = screen.getByRole("button", { name: "Load history" });
    fireEvent.click(loadButton);

    const hideButton = await screen.findByRole("button", { name: "Hide history (50)" });
    expect(hideButton).toHaveAttribute("aria-expanded", "true");
    expect(listSupportCaseEvents).toHaveBeenNthCalledWith(1, CASE_ID);
    fireEvent.click(screen.getByRole("button", { name: "Load older history" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Hide history (51)" })).toBeInTheDocument());
    expect(listSupportCaseEvents).toHaveBeenNthCalledWith(2, CASE_ID, {
      createdAt: "2026-01-01T00:00:00Z",
      id: "00000000-0000-0000-0000-000000000050",
    });

    fireEvent.click(screen.getByRole("button", { name: "Hide history (51)" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Load history" })).toHaveAttribute("aria-expanded", "false"));
  });

  it("clears the history error after a successful retry", async () => {
    listSupportCaseEvents
      .mockResolvedValueOnce({ data: makeEvents(1, 50), hasMore: true })
      .mockRejectedValueOnce(new Error("Connection interrupted"))
      .mockResolvedValueOnce({ data: makeEvents(51, 1), hasMore: false });

    render(<SupportCasesTable cases={[CASE]} total={1} page={1} perPage={20} assignees={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Load history" }));
    fireEvent.click(await screen.findByRole("button", { name: "Load older history" }));
    await screen.findByRole("alert");

    fireEvent.click(await screen.findByRole("button", { name: "Load older history" }));
    await screen.findByRole("button", { name: "Hide history (51)" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reuses an update request key when the first response is lost", async () => {
    updateSupportCase
      .mockRejectedValueOnce(new Error("Connection interrupted"))
      .mockResolvedValueOnce({ success: true });
    render(<SupportCasesTable cases={[CASE]} total={1} page={1} perPage={20} assignees={[]} />);
    fireEvent.change(screen.getByRole("combobox", { name: `Case ${CASE_ID.slice(0, 8)} status` }), { target: { value: "closed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save change" }));
    await screen.findByRole("alert");

    fireEvent.click(await screen.findByRole("button", { name: "Save change" }));
    await waitFor(() => expect(updateSupportCase).toHaveBeenCalledTimes(2));
    expect(updateSupportCase.mock.calls[1][0].requestKey).toBe(updateSupportCase.mock.calls[0][0].requestKey);
    expect(refresh).toHaveBeenCalled();
  });

  it("uses a new request key once the case has changed since a lost response", async () => {
    updateSupportCase.mockRejectedValue(new Error("Connection interrupted"));
    const closeCase = async (item: typeof CASE) => {
      const view = render(<SupportCasesTable cases={[item]} total={1} page={1} perPage={20} assignees={[]} />);
      fireEvent.change(screen.getByRole("combobox", { name: `Case ${CASE_ID.slice(0, 8)} status` }), { target: { value: "closed" } });
      fireEvent.click(screen.getByRole("button", { name: "Save change" }));
      await screen.findByRole("alert");
      view.unmount();
    };

    await closeCase(CASE);
    await closeCase({ ...CASE, updated_at: "2026-01-02T00:00:00Z" });

    expect(updateSupportCase.mock.calls[1][0].requestKey).not.toBe(updateSupportCase.mock.calls[0][0].requestKey);
  });
});
