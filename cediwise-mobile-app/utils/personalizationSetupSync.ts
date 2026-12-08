import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BudgetMutation } from "@/types/budget";
import {
  clearVitalsDraftCache,
  fetchPersonalizationStatusRemote,
  writePersonalizationStatusCache,
} from "@/utils/profileVitals";
import { enqueueMutation, loadBudgetQueue } from "@/utils/budgetStorage";
import { flushBudgetQueueUntilMutationIdsCleared } from "@/utils/budgetSync";
import { isOnline } from "@/utils/connectivity";

const PENDING_SETUP_PREFIX = "@cediwise_vitals_setup_sync:";

export type PendingPersonalizationSetup = {
  version: 1;
  userId: string;
  requiredMutationIds: string[];
  completionMutationId: string;
  createdAt: string;
  profileReady: boolean;
};

function pendingKey(userId: string) {
  return `${PENDING_SETUP_PREFIX}${userId}`;
}

export async function readPendingPersonalizationSetup(
  userId: string,
): Promise<PendingPersonalizationSetup | null> {
  try {
    const raw = await AsyncStorage.getItem(pendingKey(userId));
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const marker = value as Record<string, unknown>;
    if (
      marker.version !== 1 || marker.userId !== userId ||
      !Array.isArray(marker.requiredMutationIds) ||
      !marker.requiredMutationIds.every((id) => typeof id === "string") ||
      typeof marker.completionMutationId !== "string" ||
      typeof marker.createdAt !== "string" ||
      typeof marker.profileReady !== "boolean"
    ) return null;
    return {
      version: 1,
      userId,
      requiredMutationIds: [...marker.requiredMutationIds] as string[],
      completionMutationId: marker.completionMutationId,
      createdAt: marker.createdAt,
      profileReady: marker.profileReady,
    };
  } catch {
    return null;
  }
}

export async function writePendingPersonalizationSetup(
  marker: PendingPersonalizationSetup,
): Promise<void> {
  await AsyncStorage.setItem(pendingKey(marker.userId), JSON.stringify(marker));
}

export async function clearPendingPersonalizationSetup(userId: string): Promise<void> {
  await AsyncStorage.removeItem(pendingKey(userId));
}

export async function retryPendingPersonalizationSetup(
  userId: string,
): Promise<{ ok: boolean; error?: string }> {
  const marker = await readPendingPersonalizationSetup(userId);
  if (!marker) return { ok: true };
  if (!marker.profileReady) {
    return { ok: false, error: "Finish your saved setup on this device before syncing it to your account." };
  }
  if (!(await isOnline())) {
    return { ok: false, error: "Your setup is saved on this device and will sync when you reconnect." };
  }

  try {
    const queuedIds = (await loadBudgetQueue(userId)).items.map((item) => item.id);
    const requiredMutationIds = [...new Set([
      ...marker.requiredMutationIds,
      ...queuedIds,
    ])];
    if (requiredMutationIds.length !== marker.requiredMutationIds.length) {
      await writePendingPersonalizationSetup({
        ...marker,
        requiredMutationIds,
      });
    }
    const required = await flushBudgetQueueUntilMutationIdsCleared(
      userId,
      requiredMutationIds,
    );
    if (!required.ok) return { ok: false, error: required.error };

    const remote = await fetchPersonalizationStatusRemote(userId).catch(() => null);
    if (remote?.setupCompleted) {
      await clearPendingPersonalizationSetup(userId);
      await clearVitalsDraftCache(userId).catch(() => undefined);
      await writePersonalizationStatusCache(userId, true, {
        serverSetupCompleted: true,
        skippedVitals: false,
      });
      return { ok: true };
    }

    const queue = await loadBudgetQueue(userId);
    if (!queue.items.some((item) => item.id === marker.completionMutationId)) {
      const mutation: Omit<BudgetMutation, "retryCount"> = {
        id: marker.completionMutationId,
        userId,
        createdAt: marker.createdAt,
        kind: "upsert_profile",
        payload: { id: userId, setup_completed: true },
      };
      await enqueueMutation(userId, mutation);
    }

    const completion = await flushBudgetQueueUntilMutationIdsCleared(
      userId,
      [marker.completionMutationId],
    );
    if (!completion.ok) return { ok: false, error: completion.error };

    const confirmed = await fetchPersonalizationStatusRemote(userId);
    if (!confirmed.setupCompleted) {
      return { ok: false, error: "Setup sync is still pending. Try again shortly." };
    }

    await clearPendingPersonalizationSetup(userId);
    await clearVitalsDraftCache(userId).catch(() => undefined);
    await writePersonalizationStatusCache(userId, true, {
      serverSetupCompleted: true,
      skippedVitals: false,
    });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Setup sync failed. Try again.",
    };
  }
}
