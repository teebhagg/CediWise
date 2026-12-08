import AsyncStorage from "@react-native-async-storage/async-storage";
import * as StoreReview from "expo-store-review";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { Platform } from "react-native";

import { loadFeedbackPromptState } from "@/utils/feedbackPromptStorage";
import { canRequestStoreReviewNow } from "@/utils/homePromptPriority";

const FIVE_DAYS = 5 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
const REVIEW_KEY_PREFIX = "@cediwise_store_review_attempt_v1:";

type Args = {
  userId?: string;
  ready: boolean;
  hasSavedTransaction: boolean;
  feedbackVisible: boolean;
  blockingPromptVisible?: boolean;
};

export function useStoreReviewPrompt({ userId, ready, hasSavedTransaction, feedbackVisible, blockingPromptVisible = false }: Args) {
  const feedbackVisibleRef = useRef(feedbackVisible);
  const blockingPromptVisibleRef = useRef(blockingPromptVisible);
  const generationRef = useRef(0);
  useEffect(() => {
    feedbackVisibleRef.current = feedbackVisible;
    blockingPromptVisibleRef.current = blockingPromptVisible;
  }, [feedbackVisible, blockingPromptVisible]);

  const evaluate = useCallback(async () => {
    const canRequestReview = () => canRequestStoreReviewNow({
      development: __DEV__,
      userId,
      ready,
      hasSavedTransaction,
      platform: Platform.OS,
      feedbackVisible: feedbackVisibleRef.current,
      blockingPromptVisible: blockingPromptVisibleRef.current,
    });
    if (!canRequestReview() || !userId) return;
    const generation = ++generationRef.current;
    const stillActive = () => generationRef.current === generation;
    const key = `${REVIEW_KEY_PREFIX}${userId}`;

    try {
      if (await AsyncStorage.getItem(key)) return;
      const feedback = await loadFeedbackPromptState(userId);
      if (!stillActive() || !feedback.firstFocusAt || feedback.homeFocusCount < 4) return;
      if (Date.now() - Date.parse(feedback.firstFocusAt) < FIVE_DAYS) return;
      const lastFeedback = Math.max(
        feedback.lastSubmittedAt ? Date.parse(feedback.lastSubmittedAt) : 0,
        feedback.lastDismissedAt ? Date.parse(feedback.lastDismissedAt) : 0,
      );
      if (lastFeedback && Date.now() - lastFeedback < THIRTY_DAYS) return;
      if (!(await StoreReview.isAvailableAsync()) || !stillActive()) return;

      // Let Home settle, then avoid stacking the private feedback modal and store sheet.
      await new Promise((resolve) => setTimeout(resolve, 5000));
      if (!stillActive() || !canRequestReview()) return;
      const latestFeedback = await loadFeedbackPromptState(userId);
      const latestFeedbackAt = Math.max(
        latestFeedback.lastSubmittedAt ? Date.parse(latestFeedback.lastSubmittedAt) : 0,
        latestFeedback.lastDismissedAt ? Date.parse(latestFeedback.lastDismissedAt) : 0,
      );
      if (latestFeedbackAt && Date.now() - latestFeedbackAt < THIRTY_DAYS) return;
      if (!stillActive() || !canRequestReview()) return;
      await AsyncStorage.setItem(key, new Date().toISOString());
      if (!stillActive() || !canRequestReview()) {
        await AsyncStorage.removeItem(key);
        return;
      }
      await StoreReview.requestReview();
    } catch {
      // Store prompts are optional and must never interrupt the user's task.
    }
  }, [userId, ready, hasSavedTransaction]);

  useFocusEffect(useCallback(() => {
    void evaluate();
    return () => { generationRef.current += 1; };
  }, [evaluate]));

  useEffect(() => () => { generationRef.current += 1; }, []);
}
