import { act, fireEvent, render, screen } from "@testing-library/react";
import { CommandCenter } from "./command-center";
import { useQuickActions } from "./store";

const { findCustomers, push } = vi.hoisted(() => ({ findCustomers: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/actions/customers", () => ({ findCustomers }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => undefined;

const AMA = { id: "u1", name: "Ama Mensah", contact: "ama@example.test", email: "ama@example.test", phone: null, plan: "free" };
const type = (value: string) => fireEvent.change(screen.getByRole("combobox"), { target: { value } });

describe("CommandCenter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useQuickActions.setState({ menuOpen: false, pickFor: null, active: null });
  });

  it("opens with the shortcut and starts an action for a customer", async () => {
    findCustomers.mockResolvedValue([AMA]);
    render(<CommandCenter />);
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    await screen.findByRole("combobox");
    type("ama");
    fireEvent.click(await screen.findByText("Ama Mensah"));
    expect(screen.getByRole("option", { name: /Send an SMS/ })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByText("Open a support case"));
    expect(useQuickActions.getState()).toMatchObject({ menuOpen: false, active: { action: "case", target: { customer: AMA } } });
  });

  it("does not offer a customer without a phone when picking who to text", async () => {
    findCustomers.mockResolvedValue([AMA]);
    render(<CommandCenter />);
    act(() => useQuickActions.getState().openMenu("sms"));
    await screen.findByRole("combobox");
    type("ama");
    fireEvent.click(await screen.findByText("Ama Mensah"));
    expect(screen.getByText("No phone")).toBeInTheDocument();
    expect(useQuickActions.getState().active).toBeNull();
  });

  it("says when the search fails instead of showing no matches", async () => {
    findCustomers.mockRejectedValue(new Error("offline"));
    render(<CommandCenter />);
    act(() => useQuickActions.getState().openMenu());
    await screen.findByRole("combobox");
    type("kofi");
    expect(await screen.findByText(/search didn't work/)).toBeInTheDocument();
  });
});
