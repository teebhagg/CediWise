import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { getISOWeekLabel, reminderWeekLabel } from "./isoWeekLabel.ts";

Deno.test("Sunday's reminders carry the label the app looks up on Monday", () => {
  const sunday = new Date("2027-01-03T00:00:00Z");
  const monday = new Date("2027-01-04T07:00:00Z");
  assertEquals(getISOWeekLabel(sunday), "2026-W53");
  assertEquals(reminderWeekLabel(sunday), getISOWeekLabel(monday));
  assertEquals(reminderWeekLabel(sunday), "2027-W01");
});

Deno.test("a late or repeated run stays in the same week", () => {
  for (const day of ["2027-01-04", "2027-01-07", "2027-01-09"]) {
    assertEquals(reminderWeekLabel(new Date(`${day}T12:00:00Z`)), "2027-W01");
  }
});
