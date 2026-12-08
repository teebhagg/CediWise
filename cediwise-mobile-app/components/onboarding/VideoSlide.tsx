import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { Play } from "lucide-react-native";
import { Button } from "@/components/PlatformButton";
import { ONBOARDING_DEMO_VIDEO_CORNER_RADIUS } from "@/utils/onboardingDemoLayout";

type VideoPlayerHandle = ReturnType<typeof useVideoPlayer>;

/** Expo Video exposes seeking as an imperative native-player operation. */
function seekToStart(player: VideoPlayerHandle) {
  player.currentTime = 0;
}

type VideoSlideProps = {
  source: number;
  isActive: boolean;
  poster: ReactNode;
  /** Hold a still frame until the viewer asks to play. */
  reducedMotion?: boolean;
};

function isReadyToPlayStatus(payload: unknown): boolean {
  if (typeof payload === "string") {
    return payload === "readyToPlay";
  }

  if (payload && typeof payload === "object" && "status" in payload) {
    return (payload as { status?: string }).status === "readyToPlay";
  }

  return false;
}

function isPlaybackError(payload: unknown): boolean {
  if (typeof payload === "string") return payload === "error";
  return Boolean(
    payload &&
      typeof payload === "object" &&
      "status" in payload &&
      (payload as { status?: string }).status === "error",
  );
}

export function VideoSlide({
  source,
  isActive,
  poster,
  reducedMotion = false,
}: VideoSlideProps) {
  const [playRequested, setPlayRequested] = useState(false);
  const shouldPlay = isActive && (!reducedMotion || playRequested);
  const [isReady, setIsReady] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const hasHandledReadyRef = useRef(false);

  // Use a ref so the status listener always reads the latest isActive
  // without needing to be re-registered on every slide change
  const isActiveRef = useRef(shouldPlay);
  useEffect(() => {
    isActiveRef.current = shouldPlay;
  }, [shouldPlay]);

  const player = useVideoPlayer(source, (player) => {
    player.loop = true;
    player.muted = true;
  });

  // Register status listeners exactly ONCE per player instance.
  // isActive is read via ref to avoid tearing down/re-creating subscriptions
  // on every carousel navigation, which creates a window where events can be missed.
  useEffect(() => {
    const handleReady = () => {
      // statusChange can emit ready events multiple times; process once.
      if (hasHandledReadyRef.current) return;
      hasHandledReadyRef.current = true;
      setPlaybackError(false);
      setIsReady(true);
      if (isActiveRef.current) {
        seekToStart(player);
        player.play();
      } else {
        // Pre-buffer at position 0 so it starts instantly when focused
        seekToStart(player);
        player.pause();
      }
    };

    // Catch case where video was already ready before this effect ran
    if (isReadyToPlayStatus(player.status)) {
      handleReady();
    }
    const initialErrorTimeout = isPlaybackError(player.status)
      ? setTimeout(() => setPlaybackError(true), 0)
      : undefined;

    const statusSub = player.addListener("statusChange", (statusPayload) => {
      if (isReadyToPlayStatus(statusPayload)) {
        handleReady();
      } else if (isPlaybackError(statusPayload)) {
        setPlaybackError(true);
      }
    });

    return () => {
      if (initialErrorTimeout) clearTimeout(initialErrorTimeout);
      statusSub.remove();
    };
  }, [player]); // Only re-subscribe when the player itself changes

  // Play/pause on focus changes. Only seek when becoming active to avoid flicker loops.
  useEffect(() => {
    if (!isReady) return;

    if (shouldPlay) {
      seekToStart(player);
      player.play();
      return;
    }

    player.pause();
  }, [shouldPlay, isReady, player]);

  return (
    <View style={styles.container}>
      <VideoView
        player={player}
        style={styles.video}
        nativeControls={false}
        contentFit="contain"
      />
      {isReady && reducedMotion && !playRequested ? (
        <View style={styles.playOverlay}>
          <Button
            isIconOnly
            variant="secondary"
            onPress={() => setPlayRequested(true)}
            accessibilityLabel="Play preview"
            className="w-14 h-14"
          >
            <Play size={22} color="#F8FAFC" />
          </Button>
        </View>
      ) : null}
      {!isReady ? (
        <View
          pointerEvents="none"
          style={styles.posterOverlay}
          accessibilityLabel={playbackError ? "Video preview unavailable" : "Video preview loading"}
        >
          {poster}
          {!playbackError ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color="#a7f3d0" />
              <Text style={styles.loadingText}>Preparing preview</Text>
            </View>
          ) : (
            <Text style={styles.loadingText}>
              Preview unavailable. Continue with the steps below.
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    borderRadius: ONBOARDING_DEMO_VIDEO_CORNER_RADIUS,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: "#0f172a",
  },
  playOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  video: {
    flex: 1,
    borderRadius: ONBOARDING_DEMO_VIDEO_CORNER_RADIUS,
    borderCurve: "continuous",
  },
  posterOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: ONBOARDING_DEMO_VIDEO_CORNER_RADIUS,
    borderCurve: "continuous",
    backgroundColor: "#0B1422",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 16,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  loadingText: {
    color: "#CBD5E1",
    fontSize: 13,
    fontFamily: "Figtree-Medium",
    textAlign: "center",
  },
});
