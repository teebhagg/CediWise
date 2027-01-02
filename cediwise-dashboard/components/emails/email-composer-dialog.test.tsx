import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EmailComposerDialog } from "./email-composer-dialog";

const { queueEmailCampaign, resumeEmailCampaign } = vi.hoisted(() => ({
  queueEmailCampaign: vi.fn(),
  resumeEmailCampaign: vi.fn(),
}));
vi.mock("@/lib/actions/emails", () => ({ queueEmailCampaign, resumeEmailCampaign }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./rich-email-editor", () => ({ RichEmailEditor: () => null }));

const recipients = [{ email: "a@example.test" }, { email: "b@example.test" }, { email: "c@example.test" }];

function open(props: Partial<React.ComponentProps<typeof EmailComposerDialog>> = {}) {
  render(<EmailComposerDialog triggerLabel="Compose" audienceType="selected_users" source="users_tab" lockedRecipients recipients={recipients} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Compose" }));
}

describe("EmailComposerDialog", () => {
  beforeEach(() => vi.clearAllMocks());

  it("asks before a bulk send, then works through every batch", async () => {
    queueEmailCampaign.mockResolvedValue({ campaignId: "c1", queued: 3, failed: 0, remaining: 2, skipped: 0 });
    resumeEmailCampaign
      .mockResolvedValueOnce({ failed: 0, remaining: 1, skipped: 0 })
      .mockResolvedValueOnce({ failed: 0, remaining: 0, skipped: 0 });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Send" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Send this to 3 people?");
    expect(queueEmailCampaign).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Confirm and send" }));
    expect(await screen.findByText("Sent to 3 people.")).toBeInTheDocument();
    expect(resumeEmailCampaign).toHaveBeenCalledTimes(2);
  });

  it("offers no second send when a later batch fails", async () => {
    queueEmailCampaign.mockResolvedValue({ campaignId: "c1", queued: 3, failed: 0, remaining: 2, skipped: 0 });
    resumeEmailCampaign.mockRejectedValue(new Error("offline"));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Send" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and send" }));
    expect(await screen.findByText(/stopped part-way/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /send/i })).not.toBeInTheDocument();
  });

  it("offers no second send when the first batch stops", async () => {
    queueEmailCampaign.mockResolvedValue({ campaignId: "c1", queued: 3, failed: 0, remaining: 0, skipped: 0, stopped: true });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Send" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and send" }));
    expect(await screen.findByText(/stopped part-way/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /send/i })).not.toBeInTheDocument();
  });

  it("sends a case reply without needing the address in the browser", async () => {
    queueEmailCampaign.mockResolvedValue({ campaignId: "c1", queued: 1, failed: 0, remaining: 0, skipped: 0, caseMovedToWaiting: true });
    open({ audienceType: "single", source: "support_case", supportCaseId: "case-1", recipients: [], recipientLabel: "Ama · a***@example.test" });
    fireEvent.click(await screen.findByRole("button", { name: "Send" }));
    await waitFor(() => expect(queueEmailCampaign).toHaveBeenCalledWith(expect.objectContaining({ supportCaseId: "case-1", recipients: [] })));
    expect(await screen.findByText(/now waiting on the customer/)).toBeInTheDocument();
  });

  it("says when the rest will go once the daily limit is reached, and stops asking for more", async () => {
    resumeEmailCampaign.mockClear();
    queueEmailCampaign.mockResolvedValue({ campaignId: "c1", queued: 301, sent: 100, failed: 0, remaining: 200, skipped: 0, pausedUntil: "2027-01-03T00:00:00.000Z" });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Send" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and send" }));
    expect(await screen.findByText(/100 sent, 200 pending.*3 Jan 2027 at 12:00 am/)).toBeInTheDocument();
    expect(resumeEmailCampaign).not.toHaveBeenCalled();
  });
});
