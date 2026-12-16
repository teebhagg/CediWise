import { historyShortcutRunUrl } from "@/services/iosMomoHistoryHandoff";

it("asks the named Shortcut for the chosen number of days", () => {
  expect(historyShortcutRunUrl(7)).toBe(
    "shortcuts://run-shortcut?name=CediWise%20MoMo&input=text&text=7",
  );
});
