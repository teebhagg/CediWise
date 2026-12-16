import { historyShortcutRunUrl, IOS_MOMO_NETWORKS } from "@/services/iosMomoHistoryHandoff";

it("sends the chosen network and days to the named Shortcut", () => {
  expect(IOS_MOMO_NETWORKS[0].label).toBe("MTN");
  expect(historyShortcutRunUrl(IOS_MOMO_NETWORKS[0].sender, 7)).toBe(
    "shortcuts://run-shortcut?name=CediWise%20MoMo&input=text&text=MobileMoney%7C7",
  );
});
