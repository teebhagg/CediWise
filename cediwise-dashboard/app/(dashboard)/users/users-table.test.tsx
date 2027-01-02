"use client";

import { act, fireEvent, render, screen } from "@testing-library/react";
import type { UserWithProfile } from "@/lib/actions/users";
import { useUserSelection } from "./selection-store";
import { UsersTable } from "./users-table";

const { listMatchingUserContacts } = vi.hoisted(() => ({ listMatchingUserContacts: vi.fn() }));
vi.mock("@/lib/actions/users", () => ({ listMatchingUserContacts }));
vi.mock("@/lib/actions/emails", () => ({ queueEmailCampaign: vi.fn(), resumeEmailCampaign: vi.fn() }));
vi.mock("@/lib/actions/sms", () => ({ queueSmsCampaign: vi.fn(), resumeSmsCampaign: vi.fn() }));

let currentQuery = "page=2";
const pushMock = vi.fn((href: string) => {
  currentQuery = href.split("?")[1] ?? "";
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => new URLSearchParams(currentQuery),
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const users: UserWithProfile[] = [
  {
    id: "user-1",
    email: "test@example.com",
    phone: "233000000000",
    name: "Test User",
    createdAt: "2026-04-01T00:00:00.000Z",
    lastSignInAt: "2026-04-10T00:00:00.000Z",
    lastActiveAt: "2026-04-10T00:00:00.000Z",
    deviceAppVersion: "1.0.0",
    devicePlatform: "android",
    versionStatus: "current",
    profile: null,
    subscription: null,
  },
];

describe("UsersTable search behavior", () => {
  beforeEach(() => {
    currentQuery = "page=2";
    pushMock.mockReset();
    pushMock.mockImplementation((href: string) => {
      currentQuery = href.split("?")[1] ?? "";
    });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not update URL for 1-2 characters, applies at 3+, and clears on empty", async () => {
    const { rerender } = render(
      <UsersTable
        users={users}
        total={1}
        page={2}
        perPage={20}
        filters={{}}
      />
    );

    const input = screen.getByPlaceholderText("Search by name, email, phone, or ID...");

    fireEvent.change(input, { target: { value: "ab" } });
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(pushMock).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "abc" } });
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(pushMock).toHaveBeenLastCalledWith("/users?page=1&search=abc");

    rerender(
      <UsersTable
        users={users}
        total={1}
        page={1}
        perPage={20}
        filters={{ search: "abc" }}
      />
    );

    fireEvent.change(
      screen.getByPlaceholderText("Search by name, email, phone, or ID..."),
      { target: { value: "" } }
    );
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(pushMock).toHaveBeenLastCalledWith("/users?page=1");
  });

  it("resets filters back to page 1", () => {
    render(
      <UsersTable
        users={users}
        total={1}
        page={2}
        perPage={20}
        filters={{ search: "abcd", versionStatus: "outdated" }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(pushMock).toHaveBeenCalledWith("/users?page=1");
  });

  it("allows reverse navigation when the cursor has a previous page even if the page label is stale", () => {
    render(
      <UsersTable
        users={users}
        total={1}
        page={1}
        perPage={20}
        filters={{}}
        hasPrevious
        previousCursor={{ createdAt: "2026-04-01T00:00:00.000Z", id: "00000000-0000-0000-0000-000000000001" }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Previous/i }));
    expect(pushMock).toHaveBeenCalledWith(expect.stringContaining("direction=previous"));
    expect(pushMock).toHaveBeenCalledWith(expect.stringContaining("cursorId=00000000-0000-0000-0000-000000000001"));
  });

  it("shows the actual row count and uses the next cursor even with a stale page number", () => {
    render(
      <UsersTable
        users={users}
        total={50}
        page={999}
        perPage={20}
        filters={{}}
        hasNext
        nextCursor={{ createdAt: "2026-04-01T00:00:00.000Z", id: "00000000-0000-0000-0000-000000000002" }}
      />
    );
    expect(screen.getByText("Showing 1 of 50 users")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    expect(pushMock).toHaveBeenCalledWith(expect.stringContaining("direction=next"));
    expect(pushMock).toHaveBeenCalledWith(expect.stringContaining("cursorId=00000000-0000-0000-0000-000000000002"));
  });
});

describe("UsersTable selection", () => {
  const props = { total: 2, page: 1, perPage: 20, hasPrevious: false, hasNext: false, previousCursor: null, nextCursor: null };
  const phoneOnly = { ...users[0], id: "user-2", name: "Phone User", email: "233200000000@cediwise.phone", phone: "233200000000" };

  beforeEach(() => useUserSelection.getState().clear());

  it("keeps people selected on another page and counts who each channel can reach", () => {
    const first = render(<UsersTable {...props} users={users} filters={{}} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Test User" }));
    first.unmount();
    render(<UsersTable {...props} users={[phoneOnly]} filters={{}} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Phone User" }));
    expect(screen.getByText(/2 selected across all pages · 1 can get email/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all visible users" }));
    expect(screen.getByText(/1 selected across all pages/)).toBeInTheDocument();
  });

  it("selects everyone matching the filters, beyond the visible page", async () => {
    listMatchingUserContacts.mockResolvedValue([users[0], phoneOnly]);
    render(<UsersTable {...props} users={users} filters={{ tier: "free" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Select all 2 matching" }));
    expect(await screen.findByText(/2 selected across all pages/)).toBeInTheDocument();
    expect(listMatchingUserContacts).toHaveBeenCalledWith({ tier: "free" });
  });

  it("does not bring the selection back when it was cleared during the lookup", async () => {
    let finish: (contacts: unknown[]) => void = () => {};
    listMatchingUserContacts.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<UsersTable {...props} users={users} filters={{ tier: "free" }} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Test User" }));
    fireEvent.click(screen.getByRole("button", { name: "Select all 2 matching" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await act(async () => finish([users[0], phoneOnly]));
    expect(screen.queryByText(/selected across all pages/)).not.toBeInTheDocument();
  });

  it("offers push only when targeted push is on, and carries the selection over", () => {
    const off = render(<UsersTable {...props} users={users} filters={{}} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Test User" }));
    expect(screen.queryByRole("button", { name: "Send Push" })).not.toBeInTheDocument();
    expect(screen.getByText(/push to selected users is turned off/)).toBeInTheDocument();
    off.unmount();

    render(<UsersTable {...props} users={users} filters={{}} pushEnabled />);
    fireEvent.click(screen.getByRole("button", { name: "Send Push" }));
    expect(pushMock).toHaveBeenLastCalledWith("/announcements?audience=selected");
  });

  it("never starts a hand-picked selection from the message for the group being viewed", async () => {
    const first = render(<UsersTable {...props} users={users} filters={{}} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Test User" }));
    first.unmount();

    render(<UsersTable {...props} users={[phoneOnly]} filters={{ subscriptionStatus: "trial_ended" }} pushEnabled />);
    fireEvent.click(screen.getByRole("button", { name: "Send Push" }));
    expect(pushMock).toHaveBeenLastCalledWith("/announcements?audience=selected");
    fireEvent.click(screen.getByRole("button", { name: "Send SMS" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByDisplayValue(/trial has ended/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Send Email", hidden: true }));
    expect(await screen.findByDisplayValue("A quick update from CediWise")).toBeInTheDocument();
  });
});
