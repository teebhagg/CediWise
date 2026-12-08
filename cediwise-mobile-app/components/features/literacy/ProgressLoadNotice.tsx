import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { RefreshCw } from "lucide-react-native";
import React from "react";
import { Text, View } from "react-native";

type ProgressLoadNoticeProps = {
  loadStatus: "idle" | "loading" | "loaded" | "error";
  loadError: string | null;
  lastLoadedAt: number | null;
  onRetry: () => void;
};

export function ProgressLoadNotice({
  loadStatus,
  loadError,
  lastLoadedAt,
  onRetry,
}: ProgressLoadNoticeProps) {
  const showingStaleProgress = lastLoadedAt !== null;
  const isLoading = loadStatus === "loading";
  const isRefreshingStaleProgress = isLoading && showingStaleProgress;

  if (loadStatus !== "error" && !isLoading) return null;

  return (
    <Card
      tone="warning"
      padding="sm"
      accessibilityRole="alert"
      className="w-full"
    >
      <View className="gap-2">
        <Text className="text-amber-200 font-semibold">
          {isLoading
            ? isRefreshingStaleProgress
              ? "Refreshing learning progress"
              : "Loading learning progress"
            : "Learning progress unavailable"}
        </Text>
        <Text className="text-slate-300 text-sm">
          {isLoading
            ? isRefreshingStaleProgress
              ? "Showing your last loaded progress while it refreshes."
              : "Checking for your saved progress."
            : showingStaleProgress
              ? "Couldn't refresh your saved progress. Showing the last loaded data, which may be out of date."
              : loadError ?? "We couldn't load your saved progress, so completion counts may be unavailable."}
        </Text>
        {loadStatus === "error" && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry loading learning progress"
            onPress={onRetry}
            className="flex-row items-center gap-2 self-start rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-2"
          >
            <RefreshCw size={14} color="#FCD34D" />
            <Text className="text-amber-200 font-medium">Try again</Text>
          </Pressable>
        )}
      </View>
    </Card>
  );
}
