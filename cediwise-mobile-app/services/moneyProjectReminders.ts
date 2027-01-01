import { cancelLocalReminders, replaceLocalReminders } from "./localReminders";

export const cancelMoneyProjectReminders = () => cancelLocalReminders(["money_project"]);

export const scheduleMoneyProjectReminders = (dates: readonly Date[]) =>
  replaceLocalReminders("money_project", dates.map((date) => ({
    title: "Your rent advance",
    body: "Did you put money aside this month? Tap to record it.",
    deepLink: "/literacy/project/rent-advance",
    date,
  })));
