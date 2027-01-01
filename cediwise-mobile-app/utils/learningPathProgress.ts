import type { LearningPath, PathOutcome, PathStepId } from "@/constants/learningPaths";
import type { PathRecord } from "@/stores/learningPathsStore";
import moment from "moment";

/** Where someone is on a path. Reading and doing count once they move on; the others need an answer. */
export function getPathProgress(path: LearningPath, record: PathRecord) {
  const outcome: PathOutcome | null = path.outcomes.find((item) => item.id === record.outcome?.id) ?? null;
  const isDone = (step: PathStepId) =>
    step === "result" ? Boolean(outcome?.done)
      : step === "check" ? path.check.run(record.inputs) !== null
        : record.visited.includes(step);
  const next = path.order.find((step) => !isDone(step)) ?? null;
  return {
    outcome, isDone, next,
    started: record.visited.length > 0 || outcome !== null || Object.values(record.inputs).some((value) => value !== ""),
    finished: Boolean(outcome?.done),
  };
}

export function stepAfter(path: LearningPath, step: PathStepId): PathStepId | null {
  return path.order[path.order.indexOf(step) + 1] ?? null;
}

/** The day the app asks again, or null when the task is finished. */
export function followUpDate(outcome: PathOutcome, today: string): string | null {
  return outcome.done || !outcome.followUpDays ? null
    : moment(today, "YYYY-MM-DD", true).add(outcome.followUpDays, "days").format("YYYY-MM-DD");
}
