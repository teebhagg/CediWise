import { getLearningPath, LEARNING_PATHS } from "@/constants/learningPaths";
import { useAuth } from "@/hooks/useAuth";
import { cancelLocalReminders, replaceLocalReminders } from "@/services/localReminders";
import { getNotificationsEnabled } from "@/services/notifications";
import { EMPTY_PATH, useLearningPathsStore, type PathRecord } from "@/stores/learningPathsStore";
import { getPathProgress } from "@/utils/learningPathProgress";
import moment from "moment";
import { useEffect } from "react";

/** Every learning path with this account's progress. */
export function useLearningPaths() {
  const { user } = useAuth();
  const { ready, records } = useLearningPathsStore();
  useEffect(() => { void useLearningPathsStore.getState().init(user?.id ?? null); }, [user?.id]);
  return { ready, paths: LEARNING_PATHS.map((path) => ({ path, ...getPathProgress(path, records[path.id] ?? EMPTY_PATH) })) };
}

/** One path, and the ways to move it on. */
export function useLearningPath(pathId: string | undefined) {
  const { user } = useAuth();
  const path = getLearningPath(pathId);
  const { ready, records, update } = useLearningPathsStore();
  useEffect(() => { void useLearningPathsStore.getState().init(user?.id ?? null); }, [user?.id]);
  const record = path ? records[path.id] ?? EMPTY_PATH : EMPTY_PATH;
  return {
    ready, path, record,
    change: (next: (record: PathRecord) => PathRecord) => { if (path) update(path.id, next); },
  };
}

/** Sets one reminder for each path that is waiting on someone else's answer. */
export async function syncPathReminders(userId: string): Promise<void> {
  const { userId: owner, records } = useLearningPathsStore.getState();
  if (owner !== userId) return;
  const reminders = LEARNING_PATHS.flatMap((path) => {
    const on = records[path.id]?.outcome?.followUpOn;
    const date = on ? moment(on, "YYYY-MM-DD", true).hour(18) : null;
    return date?.isAfter(moment()) ? [{
      title: path.title,
      body: "Has anything changed? Tap to record what happened.",
      deepLink: `/literacy/path/${path.id}/result`,
      date: date.toDate(),
    }] : [];
  });
  if (reminders.length === 0) return cancelLocalReminders(["learning_path"]);
  if (await getNotificationsEnabled(userId)) await replaceLocalReminders("learning_path", reminders);
}
