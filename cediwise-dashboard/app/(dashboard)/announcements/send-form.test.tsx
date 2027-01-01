import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useUserSelection } from "../users/selection-store";
import { AnnouncementComposer } from "./send-form";

const { confirmAnnouncementCampaign, getAnnouncementPreviewAudience, previewAnnouncementCampaign, searchAnnouncementUsers, refresh } = vi.hoisted(() => ({
  confirmAnnouncementCampaign: vi.fn(),
  getAnnouncementPreviewAudience: vi.fn(),
  previewAnnouncementCampaign: vi.fn(),
  searchAnnouncementUsers: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/lib/actions/announcements", () => ({
  confirmAnnouncementCampaign,
  getAnnouncementPreviewAudience,
  previewAnnouncementCampaign,
  searchAnnouncementUsers,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

describe("AnnouncementComposer", () => {
  beforeEach(() => {
    confirmAnnouncementCampaign.mockReset();
    getAnnouncementPreviewAudience.mockReset();
    previewAnnouncementCampaign.mockReset();
    searchAnnouncementUsers.mockReset();
    refresh.mockReset();
    previewAnnouncementCampaign.mockResolvedValue({
      campaignId: "33333333-3333-4333-8333-333333333333",
      audienceType: "all",
      candidateUserCount: 2,
      recipientUserCount: 1,
      eligibleDeviceCount: 1,
      excludedUserCount: 1,
      excludedDeviceCount: 0,
      minimumAppVersion: null,
      expiresAt: "2099-10-29T12:00:00.000Z",
      canConfirm: true,
    });
    confirmAnnouncementCampaign.mockResolvedValue({
      campaignId: "33333333-3333-4333-8333-333333333333",
      queued: 1,
      accepted: 1,
      status: "sent",
    });
  });

  it("requires an explicit audience preview before confirming and reports provider acceptance", async () => {
    render(<AnnouncementComposer targetedAudienceEnabled={false} minimumAppVersion={null} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Budget update" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "Your new budget tools are ready." } });

    expect(screen.queryByRole("button", { name: /Confirm and send/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Preview campaign" }));

    await waitFor(() => expect(previewAnnouncementCampaign).toHaveBeenCalledWith(expect.objectContaining({
      title: "Budget update",
      body: "Your new budget tools are ready.",
      audience: { type: "all" },
    })));
    expect(confirmAnnouncementCampaign).not.toHaveBeenCalled();
    expect(await screen.findByText("Users matched")).toBeInTheDocument();
    expect(screen.getAllByText("Your new budget tools are ready.")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Confirm and send to 1 devices" }));

    await waitFor(() => expect(confirmAnnouncementCampaign).toHaveBeenCalledWith("33333333-3333-4333-8333-333333333333"));
    expect(await screen.findByRole("status")).toHaveTextContent("Provider accepted 1 device");
    expect(screen.queryByText(/delivered/i)).not.toBeInTheDocument();
  });

  it("starts with the people selected on the Users page, and still needs a preview", async () => {
    useUserSelection.getState().add(["user-b", "user-a"].map((id) => ({ id, email: null, phone: null, name: null })));
    render(<AnnouncementComposer targetedAudienceEnabled minimumAppVersion="0.4.0" startWithSelectedUsers />);
    useUserSelection.getState().clear();
    expect(screen.getByRole("radio", { name: /Selected users/ })).toBeChecked();
    expect(screen.getByText(/2 selected of 1,000/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Hello" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "A message" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview campaign" }));
    await waitFor(() => expect(previewAnnouncementCampaign).toHaveBeenCalledWith(expect.objectContaining({
      audience: { type: "selected", userIds: ["user-a", "user-b"] },
    })));
    expect(confirmAnnouncementCampaign).not.toHaveBeenCalled();
  });

  it("prepares an update reminder without the group-send setting, and says when devices are left to send", async () => {
    previewAnnouncementCampaign.mockResolvedValue({
      campaignId: "33333333-3333-4333-8333-333333333333", audienceType: "outdated_devices",
      candidateUserCount: 330, recipientUserCount: 330, eligibleDeviceCount: 368, excludedUserCount: 0,
      excludedDeviceCount: 0, minimumAppVersion: null, expiresAt: "2099-10-29T12:00:00.000Z", canConfirm: true,
    });
    confirmAnnouncementCampaign.mockResolvedValue({ campaignId: "x", queued: 100, accepted: 97, rejected: 3, status: "partial" });
    render(<AnnouncementComposer targetedAudienceEnabled={false} minimumAppVersion={null} startWithOutdatedDevices />);
    expect(screen.getByRole("radio", { name: /older app version/ })).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Preview campaign" }));
    await waitFor(() => expect(previewAnnouncementCampaign).toHaveBeenCalledWith(expect.objectContaining({
      title: "A new CediWise update is ready", audience: { type: "outdated" },
    })));
    expect(confirmAnnouncementCampaign).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and send to 368 devices" }));
    expect(await screen.findByRole("status")).toHaveTextContent("268 still to send");
    // The rest is resumed from the campaign. A second confirmation would have no counts to report.
    expect(screen.getByRole("button", { name: "Confirm and send to 368 devices" })).toBeDisabled();
  });

  it("warns when a reminder went out recently, without blocking the send", async () => {
    previewAnnouncementCampaign.mockResolvedValue({
      campaignId: "33333333-3333-4333-8333-333333333333", audienceType: "outdated_devices",
      candidateUserCount: 2, recipientUserCount: 2, eligibleDeviceCount: 2, excludedUserCount: 0,
      excludedDeviceCount: 0, minimumAppVersion: null, expiresAt: "2099-10-29T12:00:00.000Z", canConfirm: true,
      recentReminder: { campaignId: "old", sentAt: "2026-12-30T10:00:00.000Z", attemptedCount: 100, unfinished: true },
    });
    render(<AnnouncementComposer targetedAudienceEnabled={false} minimumAppVersion={null} startWithOutdatedDevices />);
    fireEvent.click(screen.getByRole("button", { name: "Preview campaign" }));
    expect(await screen.findByText(/already went to 100 devices/)).toHaveTextContent("Resume it instead");
    expect(screen.getByRole("link", { name: "Open that reminder" })).toHaveAttribute("href", "/announcements/old");
    expect(screen.getByRole("button", { name: "Confirm and send to 2 devices" })).toBeEnabled();
  });

  it("keeps selected-user modes disabled until the compatible mobile release gate is enabled", () => {
    render(<AnnouncementComposer targetedAudienceEnabled={false} minimumAppVersion={null} />);

    expect(screen.getByRole("radio", { name: /Selected users/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Users matching filters/ })).toBeDisabled();
    expect(screen.getByText(/disabled until the compatible mobile inbox release/i)).toBeInTheDocument();
  });

  it("loads the persisted filter snapshot and shows included and excluded users before confirmation", async () => {
    previewAnnouncementCampaign.mockResolvedValue({
      campaignId: "44444444-4444-4444-8444-444444444444",
      audienceType: "selected_group",
      candidateUserCount: 2,
      recipientUserCount: 1,
      eligibleDeviceCount: 1,
      excludedUserCount: 1,
      excludedDeviceCount: 1,
      minimumAppVersion: "1.2.0",
      expiresAt: "2099-10-29T12:00:00.000Z",
      canConfirm: true,
    });
    getAnnouncementPreviewAudience.mockResolvedValue({
      items: [
        { userId: "user-a", label: "Ama Mensah", contactHint: "a***@example.com", eligibleForInbox: true, eligibleDeviceCount: 1, excludedDeviceCount: 0 },
        { userId: "user-b", label: "User user-b", contactHint: "••••42", eligibleForInbox: false, eligibleDeviceCount: 0, excludedDeviceCount: 1 },
      ],
      total: 2,
      page: 1,
      perPage: 20,
    });
    render(<AnnouncementComposer targetedAudienceEnabled minimumAppVersion="1.2.0" />);
    fireEvent.click(screen.getByRole("radio", { name: /Users matching filters/ }));
    fireEvent.change(screen.getByLabelText("Subscription tier"), { target: { value: "budget" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Budget update" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "Your new budget tools are ready." } });
    fireEvent.click(screen.getByRole("button", { name: "Preview campaign" }));

    expect(await screen.findByText("Ama Mensah")).toBeInTheDocument();
    expect(screen.getByText("Inbox and push eligible")).toBeInTheDocument();
    expect(screen.getByText("Excluded: no compatible active device")).toBeInTheDocument();
    expect(screen.getByText("Filter snapshot: tier = budget")).toBeInTheDocument();
    expect(getAnnouncementPreviewAudience).toHaveBeenCalledWith("44444444-4444-4444-8444-444444444444", 1);
    expect(screen.getByRole("button", { name: /Confirm and send/ })).toBeEnabled();
  });

  it("ignores an in-flight preview after the draft changes", async () => {
    let resolvePreview!: (value: Record<string, unknown>) => void;
    previewAnnouncementCampaign.mockImplementation(() => new Promise((resolve) => {
      resolvePreview = resolve;
    }));
    render(<AnnouncementComposer targetedAudienceEnabled={false} minimumAppVersion={null} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Original title" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "Original body" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview campaign" }));
    await waitFor(() => expect(previewAnnouncementCampaign).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Edited title" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "Edited body" } });
    await act(async () => resolvePreview({
      campaignId: "55555555-5555-4555-8555-555555555555",
      audienceType: "all",
      candidateUserCount: 2,
      recipientUserCount: 1,
      eligibleDeviceCount: 1,
      excludedUserCount: 1,
      excludedDeviceCount: 0,
      minimumAppVersion: null,
      expiresAt: "2099-10-29T12:00:00.000Z",
      canConfirm: true,
    }));

    expect(screen.queryByText("Review campaign before sending")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirm and send/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveValue("Edited title");
    expect(screen.getByLabelText("Body")).toHaveValue("Edited body");
    expect(screen.getByRole("button", { name: "Preview campaign" })).toBeEnabled();
  });

  it("clears an invalidated preview and requires a fresh audience review", async () => {
    confirmAnnouncementCampaign.mockResolvedValue({
      campaignId: "33333333-3333-4333-8333-333333333333",
      queued: 0,
      status: "failed",
      error: "This preview expired.",
      previewInvalidated: true,
    });
    render(<AnnouncementComposer targetedAudienceEnabled={false} minimumAppVersion={null} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Budget update" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "New budget tools." } });
    fireEvent.click(screen.getByRole("button", { name: "Preview campaign" }));
    fireEvent.click(await screen.findByRole("button", { name: /Confirm and send/ }));

    expect(await screen.findByRole("status")).toHaveTextContent(/preview expired.*fresh preview/i);
    expect(screen.queryByText("Review campaign before sending")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirm and send/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview campaign" })).toBeEnabled();
  });

  it("disables an expired preview and lets the admin create a fresh one", async () => {
    previewAnnouncementCampaign
      .mockResolvedValueOnce({
        campaignId: "66666666-6666-4666-8666-666666666666",
        audienceType: "all",
        candidateUserCount: 2,
        recipientUserCount: 1,
        eligibleDeviceCount: 1,
        excludedUserCount: 1,
        excludedDeviceCount: 0,
        minimumAppVersion: null,
        expiresAt: "2000-01-01T00:00:00.000Z",
        canConfirm: true,
      })
      .mockResolvedValueOnce({
        campaignId: "77777777-7777-4777-8777-777777777777",
        audienceType: "all",
        candidateUserCount: 2,
        recipientUserCount: 1,
        eligibleDeviceCount: 1,
        excludedUserCount: 1,
        excludedDeviceCount: 0,
        minimumAppVersion: null,
        expiresAt: "2099-10-29T12:00:00.000Z",
        canConfirm: true,
      });
    render(<AnnouncementComposer targetedAudienceEnabled={false} minimumAppVersion={null} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Budget update" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "New budget tools." } });
    fireEvent.click(screen.getByRole("button", { name: "Preview campaign" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/preview expired.*fresh preview/i);
    expect(screen.getByRole("button", { name: /Confirm and send/ })).toBeDisabled();
    const freshPreviewButton = screen.getByRole("button", { name: "Create fresh preview" });
    expect(freshPreviewButton).toBeEnabled();
    fireEvent.click(freshPreviewButton);

    await waitFor(() => expect(previewAnnouncementCampaign).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: /Confirm and send/ })).toBeEnabled();
  });

  it("clears stale search matches while a new user search is pending or fails", async () => {
    searchAnnouncementUsers.mockResolvedValueOnce({
      users: [{ id: "user-a", label: "Ama Original", contactHint: "a***@example.com", activeDeviceCount: 1, compatibleDeviceCount: 1 }],
      total: 1,
    });
    render(<AnnouncementComposer targetedAudienceEnabled minimumAppVersion="1.2.0" />);
    fireEvent.click(screen.getByRole("radio", { name: /Selected users/ }));
    const search = screen.getByLabelText("Find users");
    fireEvent.change(search, { target: { value: "ama" } });
    expect(await screen.findByText("Ama Original")).toBeInTheDocument();

    let rejectSearch!: (error: Error) => void;
    searchAnnouncementUsers.mockImplementationOnce(() => new Promise((_resolve, reject) => {
      rejectSearch = reject;
    }));
    fireEvent.change(search, { target: { value: "ama other" } });
    expect(screen.queryByText("Ama Original")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByText(/Searching users/)).toBeInTheDocument();
    await waitFor(() => expect(searchAnnouncementUsers).toHaveBeenCalledTimes(2));
    await act(async () => rejectSearch(new Error("offline")));

    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
    expect(screen.queryByText("Ama Original")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("preserves manual user selections while paging search results", async () => {
    searchAnnouncementUsers.mockImplementation(async (_query: string, page: number) => ({
      users: page === 1
        ? [{ id: "user-a", label: "Ama One", contactHint: "a***@example.com", activeDeviceCount: 1, compatibleDeviceCount: 1 }]
        : [{ id: "user-b", label: "Abena Two", contactHint: "b***@example.com", activeDeviceCount: 1, compatibleDeviceCount: 1 }],
      total: 21,
    }));
    render(<AnnouncementComposer targetedAudienceEnabled minimumAppVersion="1.2.0" />);
    fireEvent.click(screen.getByRole("radio", { name: /Selected users/ }));
    fireEvent.change(screen.getByLabelText("Find users"), { target: { value: "ama" } });
    fireEvent.click(await screen.findByRole("checkbox", { name: /Select Ama One/ }));
    expect(screen.getByText(/1 matching users/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Select Abena Two/ }));
    expect(screen.getByText(/2 selected of 1,000 maximum/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("checkbox", { name: /Select Ama One/ })).toBeChecked();
    expect(screen.getByText(/2 selected of 1,000 maximum/)).toBeInTheDocument();
  });
});
