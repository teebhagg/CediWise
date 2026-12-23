import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FeatureFlagManager } from "./manager";

const { saveMobileFeatureFlag, refresh } = vi.hoisted(() => ({
  saveMobileFeatureFlag: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/lib/actions/mobile-feature-flags", () => ({ saveMobileFeatureFlag }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

describe("FeatureFlagManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("preserves edited values after a failed save and sends them again on retry", async () => {
    saveMobileFeatureFlag
      .mockResolvedValueOnce({ error: "Minimum app version must look like 1.2.3." })
      .mockResolvedValueOnce({ success: true });
    render(<FeatureFlagManager flags={[]} />);

    const card = screen.getByText("Value-first onboarding").closest('[data-slot="card"]');
    expect(card).not.toBeNull();
    const flagForm = card!.querySelector("form");
    expect(flagForm).not.toBeNull();
    const enabled = within(flagForm!).getByRole("checkbox", { name: "Enabled" });
    const rollout = within(flagForm!).getByRole("spinbutton", { name: "Rollout percentage" });
    const platform = within(flagForm!).getByRole("combobox", { name: "Platform" });
    const minimum = within(flagForm!).getByRole("textbox", { name: "Minimum app version (optional)" });
    fireEvent.click(enabled);
    fireEvent.change(rollout, { target: { value: "42" } });
    fireEvent.change(platform, { target: { value: "ios" } });
    fireEvent.change(minimum, { target: { value: "bad-version" } });

    const form = enabled.closest("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    await screen.findByRole("status");
    expect(enabled).toBeChecked();
    expect(rollout).toHaveValue(42);
    expect(platform).toHaveValue("ios");
    expect(minimum).toHaveValue("bad-version");
    expect(saveMobileFeatureFlag).toHaveBeenNthCalledWith(1, {
      flagKey: "value_first_onboarding_v1",
      enabled: true,
      rolloutPercentage: 42,
      platform: "ios",
      minimumAppVersion: "bad-version",
    });

    fireEvent.change(minimum, { target: { value: "0.4.1" } });
    fireEvent.submit(form!);
    await waitFor(() => expect(saveMobileFeatureFlag).toHaveBeenCalledTimes(2));

    expect(enabled).toBeChecked();
    expect(rollout).toHaveValue(42);
    expect(platform).toHaveValue("ios");
    expect(minimum).toHaveValue("0.4.1");
    expect(saveMobileFeatureFlag).toHaveBeenNthCalledWith(2, {
      flagKey: "value_first_onboarding_v1",
      enabled: true,
      rolloutPercentage: 42,
      platform: "ios",
      minimumAppVersion: "0.4.1",
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
