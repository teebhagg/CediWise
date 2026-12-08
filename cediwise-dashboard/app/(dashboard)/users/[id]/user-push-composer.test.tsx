import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { UserPushComposer } from "./user-push-composer";

const { refresh, sendAnnouncementToUser } = vi.hoisted(() => ({
  refresh: vi.fn(),
  sendAnnouncementToUser: vi.fn(),
}));

vi.mock("@/lib/actions/announcements", () => ({ sendAnnouncementToUser }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

describe("UserPushComposer", () => {
  beforeEach(() => {
    refresh.mockReset();
    sendAnnouncementToUser.mockReset();
    sessionStorage.clear();
  });

  it("reuses the same idempotency key when retrying an uncertain identical request", async () => {
    sendAnnouncementToUser
      .mockRejectedValueOnce(new Error("Connection lost"))
      .mockResolvedValueOnce({ campaignId: "campaign-1", queued: 1, accepted: 1, status: "sent" });
    render(<UserPushComposer userId="user-1" hasActiveDevice />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Account update" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "A new statement is ready." } });

    fireEvent.click(screen.getByRole("button", { name: "Send push" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
    fireEvent.click(screen.getByRole("button", { name: "Send push" }));

    await waitFor(() => expect(screen.getByText(/Campaign sent/)).toBeInTheDocument());
    const firstRequest = sendAnnouncementToUser.mock.calls[0][0];
    const retryRequest = sendAnnouncementToUser.mock.calls[1][0];
    expect(retryRequest.idempotencyKey).toBe(firstRequest.idempotencyKey);
    expect(retryRequest).toMatchObject({
      targetUserId: "user-1",
      title: "Account update",
      body: "A new statement is ready.",
    });
  });

  it("recovers the same idempotency key after reload for an uncertain request", async () => {
    sendAnnouncementToUser
      .mockRejectedValueOnce(new Error("Connection lost"))
      .mockResolvedValueOnce({ campaignId: "campaign-1", queued: 1, accepted: 1, status: "sent" });
    const firstRender = render(<UserPushComposer userId="user-1" hasActiveDevice />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Account update" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "A new statement is ready." } });
    fireEvent.click(screen.getByRole("button", { name: "Send push" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
    const firstKey = sendAnnouncementToUser.mock.calls[0][0].idempotencyKey;

    firstRender.unmount();
    render(<UserPushComposer userId="user-1" hasActiveDevice />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Account update" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "A new statement is ready." } });
    fireEvent.click(screen.getByRole("button", { name: "Send push" }));

    await waitFor(() => expect(screen.getByText(/Campaign sent/)).toBeInTheDocument());
    expect(sendAnnouncementToUser.mock.calls[1][0].idempotencyKey).toBe(firstKey);
    expect(sessionStorage.length).toBe(0);
  });

  it("uses a fresh key only after the server confirms the previous campaign was deleted", async () => {
    sendAnnouncementToUser
      .mockResolvedValueOnce({
        campaignId: "",
        queued: 0,
        status: "failed",
        error: "This campaign was deleted. This retry was not sent; start a new request to send again.",
      })
      .mockResolvedValueOnce({ campaignId: "campaign-2", queued: 1, accepted: 1, status: "sent" });
    render(<UserPushComposer userId="user-1" hasActiveDevice />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Account update" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "A new statement is ready." } });
    fireEvent.click(screen.getByRole("button", { name: "Send push" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/retry was not sent.*click send push again/i);

    fireEvent.click(screen.getByRole("button", { name: "Send push" }));
    await waitFor(() => expect(screen.getByText(/Campaign sent/)).toBeInTheDocument());

    expect(sendAnnouncementToUser.mock.calls[1][0].idempotencyKey)
      .not.toBe(sendAnnouncementToUser.mock.calls[0][0].idempotencyKey);
  });
});
