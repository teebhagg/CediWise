import { fireEvent, render, screen } from "@testing-library/react";
import { GroupOutreach } from "./group-outreach";
import { useUserSelection } from "./selection-store";

const { listMatchingUserContacts, queueEmailCampaign, push } = vi.hoisted(() => ({
  listMatchingUserContacts: vi.fn(), queueEmailCampaign: vi.fn(), push: vi.fn(),
}));
vi.mock("@/lib/actions/users", () => ({ listMatchingUserContacts }));
vi.mock("@/lib/actions/emails", () => ({ queueEmailCampaign, resumeEmailCampaign: vi.fn() }));
vi.mock("@/lib/actions/sms", () => ({ queueSmsCampaign: vi.fn(), resumeSmsCampaign: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("@/components/emails/rich-email-editor", () => ({ RichEmailEditor: () => null }));

const contacts = [
  { id: "u1", email: "a@example.test", phone: null, name: "Ama" },
  { id: "u2", email: "b@example.test", phone: null, name: "Kofi" },
  { id: "u3", email: "233@cediwise.phone", phone: "+233200000000", name: null },
];
const filters = { subscriptionStatus: "trial_ended" } as const;

describe("GroupOutreach", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useUserSelection.setState({ selected: {} });
    listMatchingUserContacts.mockResolvedValue(contacts);
  });

  it("emails everyone reachable with the group's message, after a confirmation", async () => {
    queueEmailCampaign.mockResolvedValue({ campaignId: "c1", queued: 2, failed: 0, remaining: 0, skipped: 0 });
    render(<GroupOutreach group="trial_ended" filters={filters} total={3} pushEnabled />);
    fireEvent.click(screen.getByRole("button", { name: "Email" }));
    expect(await screen.findByDisplayValue("Your CediWise free trial has ended")).toBeInTheDocument();
    expect(screen.getByText(/2 of 3 people have an email address/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(queueEmailCampaign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm and send" }));
    expect(await screen.findByText("Sent to 2 people.")).toBeInTheDocument();
    expect(queueEmailCampaign).toHaveBeenCalledWith(expect.objectContaining({
      templateKey: "general_update",
      ctaUrl: "https://cediwise.app/pricing",
      recipients: [expect.objectContaining({ userId: "u1" }), expect.objectContaining({ userId: "u2" })],
    }));
  });

  it("starts an SMS with the group's message", async () => {
    render(<GroupOutreach group="trial_ended" filters={filters} total={3} pushEnabled />);
    fireEvent.click(screen.getByRole("button", { name: "SMS" }));
    expect(await screen.findByDisplayValue(/your CediWise free trial has ended/)).toBeInTheDocument();
    expect(screen.getByText(/1 of 3 people have a phone number/)).toBeInTheDocument();
  });

  it("replaces an earlier selection before a push, so nobody else is included", async () => {
    useUserSelection.getState().add([{ id: "other", email: null, phone: null, name: null }]);
    render(<GroupOutreach group="trial_ended" filters={filters} total={3} pushEnabled />);
    fireEvent.click(screen.getByRole("button", { name: "Push" }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/announcements?audience=selected&message=trial_ended"));
    expect(Object.keys(useUserSelection.getState().selected)).toEqual(["u1", "u2", "u3"]);
  });

  it("keeps the update reminder available while other targeted push is off", () => {
    const { rerender } = render(<GroupOutreach group="no_profile" filters={{ profileStatus: "missing" }} total={3} pushEnabled={false} />);
    expect(screen.queryByRole("button", { name: "Push" })).not.toBeInTheDocument();
    rerender(<GroupOutreach group="old_version" filters={{ versionStatus: "outdated" }} total={3} pushEnabled={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Push" }));
    expect(push).toHaveBeenCalledWith("/announcements?audience=outdated");
  });
});
