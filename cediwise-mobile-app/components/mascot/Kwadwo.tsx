import { Canvas, Group, Path, RoundedRect, type Transforms3d } from "@shopify/react-native-skia";
import * as Haptics from "expo-haptics";
import { NavigationContext } from "expo-router/react-navigation";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Keyboard, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
  cancelAnimation,
  Easing,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { getWatchedInput, subscribeToWatchedInput } from "./kwadwoAttention";
import { gazeTowards, typingPoint, type Gaze } from "./kwadwoGaze";
import { eyeOpenness, headTilt, LIFE_MS } from "./kwadwoLife";
import {
  KWADWO_BASE,
  KWADWO_BODY_PATH,
  KWADWO_CENTRE,
  KWADWO_POSES,
  type KwadwoMood,
  type KwadwoPose,
} from "./kwadwoPoses";

const GREEN = "#00BC7D";
const INK = "#000000";
/** The 200-wide drawing plus a margin, with extra room above for the hop. */
const STAGE = 216;
const MARGIN = { x: 8, top: 16 };
/** Eyes lean like the italic letters in the logo. A matrix, because Skia 2.6's `skewX` slants vertically. */
const EYE_SLANT: Transforms3d = [{ matrix: [1, -Math.tan(Math.PI / 18), 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }];

const UPRIGHT: Transforms3d = [{ matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }];
const AHEAD: Gaze = { x: 0, y: 0 };
/** How far his eyes travel at full gaze, in drawing units. */
const GAZE = { x: 15, y: 20 };
const TAP_SMILE_MS = 1300;
/** Below this he is an icon inside a button or a line of text, so touches belong to those. */
const MIN_TOUCH_SIZE = 48;

const easeOut = Easing.out(Easing.cubic);
const easeIn = Easing.in(Easing.quad);

type Props = {
  mood?: KwadwoMood;
  size?: number;
  /** Leave out when nearby text already says the same thing; he is then hidden from screen readers. */
  accessibilityLabel?: string;
  /** Reacts to taps and follows a held finger. Off by default at icon sizes. */
  interactive?: boolean;
};

/**
 * The CediWise mascot. Change `mood` and he blinks into the new expression.
 * While a text field is in use he looks at it, and he smiles when tapped.
 * He blinks and tilts his head wherever he appears, unless the phone is set to reduce motion.
 */
export function Kwadwo({
  mood: givenMood = "idle",
  size = 120,
  accessibilityLabel,
  interactive = size >= MIN_TOUCH_SIZE,
}: Props) {
  const reduceMotion = useReducedMotion();
  const showing = useScreenShowing();
  const view = useRef<View>(null);
  const [watching, setWatching] = useState(false);
  const [tapped, setTapped] = useState(false);
  const mood = currentMood(givenMood, { watching, tapped });

  const gaze = useSharedValue<Gaze>(AHEAD);
  /** Where he looks when nobody is touching him. */
  const restGaze = useSharedValue<Gaze>(AHEAD);
  const pressed = useSharedValue(0);
  const shake = useSharedValue(0);

  useEffect(() => {
    let mounted = true;
    const lookAt = (next: Gaze) => {
      restGaze.set(next);
      gaze.set(reduceMotion ? next : withTiming(next, { duration: 220, easing: easeOut }));
    };
    const look = () => {
      const target = getWatchedInput();
      setWatching(target != null);
      if (!target) return lookAt(AHEAD);
      view.current?.measureInWindow((x, y, width, height) => {
        target.input.measureInWindow((fx, fy, fieldWidth, fieldHeight) => {
          if (!mounted || getWatchedInput()?.input !== target.input) return;
          const field = { x: fx, y: fy, width: fieldWidth, height: fieldHeight };
          lookAt(gazeTowards({ x: x + width / 2, y: y + height / 2 }, typingPoint(field, target.length), width / 2));
        });
      });
    };
    if (getWatchedInput()) look();
    const unsubscribe = subscribeToWatchedInput(look);
    // The keyboard can move both him and the field after focus.
    const keyboard = Keyboard.addListener("keyboardDidShow", look);
    return () => {
      mounted = false;
      unsubscribe();
      keyboard.remove();
    };
  }, [gaze, reduceMotion, restGaze]);

  useEffect(() => {
    if (!tapped) return;
    const timer = setTimeout(() => setTapped(false), TAP_SMILE_MS);
    return () => clearTimeout(timer);
  }, [tapped]);

  const onTap = useCallback(() => {
    void Haptics.selectionAsync().catch(() => undefined);
    setTapped(true);
  }, []);

  const lookAtFinger = (x: number, y: number) => {
    "worklet";
    gaze.set(withTiming(gazeTowards({ x: size / 2, y: size / 2 }, { x, y }, size / 2), { duration: 90 }));
  };
  // Held, not dragged at once, so a scroll that starts on him still scrolls.
  const follow = Gesture.Pan()
    .enabled(interactive)
    .activateAfterLongPress(160)
    .shouldCancelWhenOutside(false)
    .onBegin((event) => {
      pressed.set(withTiming(1, { duration: 90 }));
      lookAtFinger(event.x, event.y);
    })
    .onUpdate((event) => lookAtFinger(event.x, event.y))
    .onFinalize(() => {
      pressed.set(withTiming(0, { duration: 180, easing: easeOut }));
      gaze.set(withTiming(restGaze.get(), { duration: 220, easing: easeOut }));
    });
  const tap = Gesture.Tap()
    .enabled(interactive)
    .onEnd((_event, success) => {
      if (success) scheduleOnRN(onTap);
    });
  const from = useSharedValue<KwadwoPose>(KWADWO_POSES[mood]);
  const to = useSharedValue<KwadwoPose>(KWADWO_POSES[mood]);
  /** 0 to 1 from the old mood to the new one. The eyes are shut halfway. */
  const change = useSharedValue(1);
  const hop = useSharedValue(0);
  const life = useSharedValue(0);
  const shown = useRef(mood);

  useEffect(() => {
    const previous = shown.current;
    shown.current = mood;
    from.set(KWADWO_POSES[previous]);
    to.set(KWADWO_POSES[mood]);
    if (reduceMotion) {
      change.set(1);
      hop.set(0);
      shake.set(0);
      return;
    }
    if (previous !== mood) {
      change.set(0);
      change.set(withTiming(1, { duration: 320, easing: Easing.inOut(Easing.quad) }));
    }
    // Not `withRepeat`: he trembles once, then holds the look without distracting from the message.
    shake.set(
      mood === "scared" && previous !== mood
        ? withDelay(160, withSequence(...[1, -1, 1, -1, 1, -1, 0.6, -0.6, 0].map((v) => withTiming(v, { duration: 55 }))))
        : 0,
    );
    if (mood === "happy") {
      const jump = (height: number, ms: number) => [
        withTiming(height, { duration: ms, easing: easeOut }),
        withTiming(0, { duration: ms, easing: easeIn }),
      ];
      hop.set(withDelay(200, withSequence(...jump(1, 190), ...jump(0.6, 150))));
    } else {
      hop.set(withTiming(0, { duration: 120 }));
    }
  }, [change, from, hop, mood, reduceMotion, shake, to]);

  useEffect(() => {
    if (reduceMotion || !showing) return;
    life.set(withRepeat(withTiming(1, { duration: LIFE_MS, easing: Easing.linear }), -1));
    return () => {
      cancelAnimation(life);
      life.set(0);
    };
  }, [life, reduceMotion, showing]);

  const body = useDerivedValue(() => {
    const p = change.value;
    const mix = (a: number, b: number) => a + (b - a) * p;
    const breath = Math.sin(life.value * Math.PI * 4) * 0.012;
    const stretch = hop.value * 0.05;
    return [
      { translateX: KWADWO_CENTRE + shake.value * 4 },
      { translateY: KWADWO_BASE - hop.value * 16 },
      { scaleX: mix(from.value.scaleX, to.value.scaleX) - breath - stretch + pressed.value * 0.03 },
      { scaleY: mix(from.value.scaleY, to.value.scaleY) + breath + stretch - pressed.value * 0.06 },
      { translateY: KWADWO_CENTRE - KWADWO_BASE },
      { rotate: ((mix(from.value.tilt, to.value.tilt) + gaze.value.x * 4 + headTilt(life.value)) * Math.PI) / 180 },
      { translateX: -KWADWO_CENTRE },
      { translateY: -KWADWO_CENTRE },
    ];
  });

  return (
    <GestureDetector gesture={Gesture.Simultaneous(follow, tap)}>
    <View
      ref={view}
      collapsable={false}
      accessible={accessibilityLabel != null}
      accessibilityRole={accessibilityLabel != null ? "image" : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={accessibilityLabel == null}
      importantForAccessibility={accessibilityLabel == null ? "no-hide-descendants" : "yes"}
      style={{ width: size, height: size }}
    >
      <Canvas style={{ flex: 1 }}>
        <Group transform={[{ scale: size / STAGE }, { translateX: MARGIN.x }, { translateY: MARGIN.top }]}>
          <Group transform={body}>
            <Path path={KWADWO_BODY_PATH} color={GREEN} />
            <Eye index={0} from={from} to={to} change={change} life={life} gaze={gaze} />
            <Eye index={1} from={from} to={to} change={change} life={life} gaze={gaze} />
          </Group>
        </Group>
      </Canvas>
    </View>
    </GestureDetector>
  );
}

/** False while another screen covers his. Tabs stay mounted, so he would otherwise keep animating unseen. */
function useScreenShowing() {
  // The tour card can sit outside any screen, where there is no navigation to ask.
  const navigation = useContext(NavigationContext);
  // Starts true, so a missed event can only leave him moving, never frozen on a visible screen.
  const [showing, setShowing] = useState(true);
  useEffect(() => {
    const stopFocus = navigation?.addListener("focus", () => setShowing(true));
    const stopBlur = navigation?.addListener("blur", () => setShowing(false));
    return () => {
      stopFocus?.();
      stopBlur?.();
    };
  }, [navigation]);
  return showing;
}

/** An error outranks everything, then a tap, then the field being typed in. */
export function currentMood(mood: KwadwoMood, { watching, tapped }: { watching: boolean; tapped: boolean }): KwadwoMood {
  if (mood === "scared") return mood;
  if (tapped) return "happy";
  // Closed eyes cannot look at anything.
  if (watching && (mood === "happy" || mood === "encourage" || mood === "resting")) return "idle";
  return mood;
}

function Eye({ index, from, to, change, life, gaze }: {
  index: 0 | 1;
  from: SharedValue<KwadwoPose>;
  to: SharedValue<KwadwoPose>;
  change: SharedValue<number>;
  life: SharedValue<number>;
  gaze: SharedValue<Gaze>;
}) {
  /** Swaps shape while shut, so an open eye never has to morph into a smile. */
  const pose = useDerivedValue(() => (change.value < 0.5 ? from.value : to.value));
  const eye = useDerivedValue(() => pose.value.eyes[index]);

  const place = useDerivedValue(() => {
    const p = change.value;
    const a = from.value.eyes[index];
    const b = to.value.eyes[index];
    const t = life.value;
    const looking = Math.min(1, Math.hypot(gaze.value.x, gaze.value.y));
    const glance = headTilt(t) * (1 - looking);
    const shut = Math.max(0.1, Math.abs(2 * p - 1));
    return [
      { translateX: a.x + (b.x - a.x) * p + (eye.value.arc ? 0 : glance + gaze.value.x * GAZE.x) },
      { translateY: a.y + (b.y - a.y) * p + (eye.value.arc ? 0 : gaze.value.y * GAZE.y) },
      { scaleY: Math.min(shut, eyeOpenness(t)) },
    ];
  });
  const x = useDerivedValue(() => -eye.value.w / 2);
  const y = useDerivedValue(() => -eye.value.h / 2);
  const width = useDerivedValue(() => eye.value.w);
  const height = useDerivedValue(() => eye.value.h);
  const r = useDerivedValue(() => Math.min(eye.value.w, eye.value.h) * (pose.value.worried ? 0.5 : 0.36));
  const openOpacity = useDerivedValue(() => (eye.value.arc ? 0 : 1));
  const slant = useDerivedValue(() => (pose.value.worried ? UPRIGHT : EYE_SLANT));
  const worryOpacity = useDerivedValue(() => (pose.value.worried ? 1 : 0));
  const smileOpacity = useDerivedValue(() => (eye.value.arc ? 1 : 0));

  return (
    <Group transform={place}>
      <Group transform={slant}>
        <RoundedRect x={x} y={y} width={width} height={height} r={r} color={INK} opacity={openOpacity} />
      </Group>
      <Path
        path="M-14 7Q0 -19 14 7"
        style="stroke"
        strokeWidth={11}
        strokeCap="round"
        color={INK}
        opacity={smileOpacity}
      />
      <Path
        path={index === 0 ? "M-20 -27L14 -39" : "M20 -27L-14 -39"}
        style="stroke"
        strokeWidth={9}
        strokeCap="round"
        color={INK}
        opacity={worryOpacity}
      />
    </Group>
  );
}
