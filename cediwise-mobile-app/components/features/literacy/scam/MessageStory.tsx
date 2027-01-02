import {
  Canvas,
  Circle,
  Group,
  Path,
  Rect,
  rect,
  RoundedRect,
  rrect,
  Text,
  useFont,
  type SkFont,
} from "@shopify/react-native-skia";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { useWindowDimensions, View } from "react-native";
import {
  cancelAnimation,
  Easing,
  interpolate,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import type { ScamChannel } from "@/constants/scamGame";

import type { MessageStoryContent, StoryPlace } from "./messageStories";
import { c } from "./theme";

// Everything is drawn on a 350 x 196 stage, then scaled to the screen.
const W = 350;
const H = 196;
const STREET = 160;
const SIDE_PADDING = 40;
const GUESS_MS = 4000;
const REVEAL_MS = 5000;

const skin = "#9A6238";
const skinDark = "#7C4C2A";
const sky = "#7CC8F2";
const stone = "#D9E2EF";
const stoneDark = "#AEBBCF";
const navy = "#1E3A8A";
export const gold = "#FBBF24";
const violet = "#8B5CF6";
const CONFETTI = [gold, violet, "#059669", "#F43F5E", navy];

export type T = SharedValue<number>;
/** Each answer has its own ending: `missed` is a real message called a scam, `fooled` a scam called real. */
type Mode = "guess" | "real" | "missed" | "scam" | "fooled";

/** The one frame that tells the story when motion is reduced. */
const STILL: Record<Mode, number> = { guess: 0.45, real: 0.45, missed: 0.45, scam: 0.4, fooled: 0.4 };
const MODE_TINT: Record<Mode, string> = { guess: navy, real: "#047857", missed: "#B45309", scam: "#BE123C", fooled: "#9F1239" };

/** 0 to 1 between two moments of the loop, landing softly. */
export function ease(t: number, from: number, to: number) {
  "worklet";
  const p = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return 1 - (1 - p) ** 3;
}

/** As `ease`, but goes a little past the end and settles. */
export function pop(t: number, from: number, to: number) {
  "worklet";
  const p = Math.min(1, Math.max(0, (t - from) / (to - from))) - 1;
  return 1 + 2.4 * p ** 3 + 1.4 * p ** 2;
}

const PLACE_NAME: Record<StoryPlace, string> = {
  bank: "A bank",
  gift: "A gift box",
  shop: "A shop",
  office: "An office",
  house: "A house",
  church: "A church",
  parcel: "A large parcel",
  coins: "A pile of coins",
};

type Props = { story: MessageStoryContent; channel: ScamChannel; revealed: boolean; scam: boolean; correct: boolean };

/**
 * A phone in hand, the message beside it and its claim across the street. While guessing, real and
 * scam messages look the same. Once `revealed`, the ending depends on the message and the answer.
 */
export function MessageStory({ story, channel, revealed, scam, correct }: Props) {
  const reduceMotion = useReducedMotion();
  const mode: Mode = !revealed ? "guess" : scam ? (correct ? "scam" : "fooled") : correct ? "real" : "missed";
  const title = useFont(require("../../../../assets/fonts/Figtree-Bold.ttf"), 13);
  const small = useFont(require("../../../../assets/fonts/Figtree-Bold.ttf"), 11);

  const helper =
    story.helper ?? (story.place === "bank" ? "A bank worker" : story.place === "shop" ? "A shop worker" : "A staff member");
  const says = `${story.title}. ${story.detail}.`;
  const label = {
    guess: `A hand holds a phone. The message says: ${says} ${PLACE_NAME[story.place]}${story.sign ? ` marked ${story.sign}` : ""} stands across the street.`,
    real: `${helper} steps out and waves while confetti falls. This is real.`,
    missed: `${helper} steps out and shrugs, puzzled. This was real.`,
    scam: "A thief runs away across the street, dropping money. This is a scam.",
    fooled: "A thief snatches your money from the phone and runs off with it. This was a scam.",
  }[mode];

  return (
    <Scene label={label}>
      {/* A new key per mode restarts the clock, so each story begins at its first beat. */}
      <Stage key={mode} mode={mode} story={story} channel={channel} title={title} small={small} still={reduceMotion} />
    </Scene>
  );
}

/** The rounded stage every story is drawn on, as wide as the screen allows. */
export function Scene({ label, children }: { label: string; children: ReactNode }) {
  const scale = (useWindowDimensions().width - SIDE_PADDING) / W;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ alignSelf: "center" }}>
      <Canvas style={{ width: W * scale, height: H * scale }}>
        <Group transform={[{ scale }]} clip={rrect(rect(0, 0, W, H), 24, 24)}>
          {children}
        </Group>
      </Canvas>
    </View>
  );
}

/** The clock behind a story: 0 to 1 on repeat, or one fixed frame when motion is reduced. */
export function useLoop(still: boolean, duration: number, stillAt: number) {
  const t = useSharedValue(still ? stillAt : 0);
  useEffect(() => {
    if (still) return;
    t.value = withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1);
    return () => cancelAnimation(t);
  }, [duration, still, t]);
  return t;
}

type StageProps = {
  mode: Mode;
  story: MessageStoryContent;
  channel: ScamChannel;
  title: SkFont | null;
  small: SkFont | null;
  still: boolean;
};

function Stage({ mode, story, channel, title, small, still }: StageProps) {
  const t = useLoop(still, mode === "guess" ? GUESS_MS : REVEAL_MS, STILL[mode]);

  return (
    <Group>
      <Backdrop t={t} />
      <Place t={t} mode={mode} story={story} small={small} />
      {mode === "guess" ? <Parcel t={t} text={story.parcel} pays={story.pays} small={small} /> : null}
      {/* Behind the worker, so the burst never hides their face. */}
      {mode === "real" ? <Confetti t={t} /> : null}
      {mode === "real" || mode === "missed" ? <Teller t={t} sad={mode === "missed"} place={story.place} title={title} /> : null}
      {mode === "scam" || mode === "fooled" ? <Thief t={t} act={mode === "fooled" ? "snatch" : "flee"} small={small} /> : null}
      <HandAndPhone t={t} mode={mode} channel={channel} loss={story.loss} title={title} />
      {mode === "fooled" ? <SnatchedNote t={t} text={story.parcel} small={small} /> : null}
      <Bubble t={t} mode={mode} story={story} title={title} small={small} />
    </Group>
  );
}

/* ---------- Scenery ---------- */

export function Backdrop({ t }: { t: T }) {
  // One full sine per loop, so the clouds return to where they started.
  const near = useDerivedValue(() => [{ translateX: Math.sin(t.value * Math.PI * 2) * 6 }]);
  const far = useDerivedValue(() => [{ translateX: Math.sin(t.value * Math.PI * 2) * -4 }]);
  return (
    <Group>
      <Rect x={0} y={0} width={W} height={H} color={sky} />
      <Rect x={0} y={84} width={W} height={76} color="#A9DDF7" />
      <Circle cx={262} cy={30} r={20} color="#FDE68A" opacity={0.55} />
      <Circle cx={262} cy={30} r={13} color="#FCD34D" />
      <Group transform={far}>
        <Path path="M20 34 h34 a7 7 0 0 0 -6 -11 a11 11 0 0 0 -20 -1 a7 7 0 0 0 -8 12 Z" color="#E3F4FD" />
      </Group>
      <Group transform={near}>
        <Path path="M290 40 h36 a8 8 0 0 0 -6 -12 a11 11 0 0 0 -20 -2 a8 8 0 0 0 -10 14 Z" color="#FFFFFF" />
      </Group>
      <Path
        path="M0 160 V112 H22 V96 H48 V120 H70 V104 H98 V126 H118 V90 H146 V116 H166 V102 H192 V124 H214 V98 H240 V160 Z"
        color="#86BFDF"
      />
      <Path
        path="M126 98 h5 v6 h-5 Z M135 98 h5 v6 h-5 Z M126 110 h5 v6 h-5 Z M174 110 h5 v6 h-5 Z M78 112 h5 v6 h-5 Z M222 108 h5 v6 h-5 Z"
        color="#D6EEFA"
      />
      <Path
        path="M100 160 C104 146 118 146 122 153 C128 142 146 144 148 160 Z M196 160 C200 149 214 149 218 160 Z"
        color="#4CAF78"
      />
      <Rect x={0} y={STREET} width={W} height={H - STREET} color="#7B8794" />
      <Rect x={0} y={STREET} width={W} height={6} color="#D5DBE3" />
      <Path
        path="M120 183 h26 M168 183 h26 M216 183 h26 M264 183 h26 M312 183 h26"
        style="stroke"
        strokeWidth={2.5}
        strokeCap="round"
        color="#F1F5F9"
      />
    </Group>
  );
}

function Place({ t, mode, story, small }: { t: T; mode: Mode; story: MessageStoryContent; small: SkFont | null }) {
  switch (story.place) {
    case "bank":
      return <Bank small={small} />;
    case "gift":
      return <Gift t={t} mode={mode} />;
    case "shop":
      return <Shop sign={story.sign} small={small} />;
    case "office":
      return <Office sign={story.sign} small={small} />;
    case "house":
      return <House />;
    case "church":
      return <Church />;
    case "parcel":
      return <Crate t={t} />;
    case "coins":
      return <Coins t={t} />;
  }
}

/** The name over a door, centred on the building. */
function Sign({ text = "", y, small }: { text?: string; y: number; small: SkFont | null }) {
  return small ? <Text x={290 - small.measureText(text).width / 2} y={y} text={text} font={small} color="#FFFFFF" /> : null;
}

function Shop({ sign, small }: { sign?: string; small: SkFont | null }) {
  return (
    <Group>
      <Rect x={242} y={78} width={96} height={82} color="#FDE9C9" />
      <Rect x={326} y={78} width={12} height={82} color="#EBCD9C" />
      <RoundedRect x={236} y={66} width={108} height={20} r={4} color="#0F766E" />
      <Sign text={sign} y={80} small={small} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Path key={i} path={`M${239 + i * 17} 86 h17 v14 a8.5 8.5 0 0 1 -17 0 Z`} color={i % 2 ? "#FFFFFF" : "#14B8A6"} />
      ))}
      <RoundedRect x={248} y={114} width={44} height={30} r={3} color="#0F766E" />
      <Rect x={251} y={117} width={38} height={24} color="#BFE9F5" />
      <Path path="M254 141 v-9 h8 v9 Z M276 141 v-12 h9 v12 Z" color={gold} />
      <Circle cx={269} cy={136} r={5} color="#F43F5E" />
      <RoundedRect x={300} y={112} width={24} height={48} r={3} color="#0F766E" />
      <Rect x={304} y={117} width={16} height={20} color="#BFE9F5" />
      <Circle cx={320} cy={142} r={1.6} color={gold} />
      <Rect x={238} y={156} width={104} height={5} color={stone} />
    </Group>
  );
}

function Office({ sign, small }: { sign?: string; small: SkFont | null }) {
  return (
    <Group>
      <Rect x={246} y={54} width={88} height={106} color="#EEF2FF" />
      <Rect x={322} y={54} width={12} height={106} color="#C7D2FE" />
      <RoundedRect x={240} y={62} width={100} height={20} r={4} color="#4338CA" />
      <Sign text={sign} y={76} small={small} />
      {[89, 106, 123].map((y) =>
        [253, 270, 287, 304].map((x) =>
          y === 123 && (x === 270 || x === 287) ? null : (
            <RoundedRect key={`${x}-${y}`} x={x} y={y} width={12} height={11} r={2} color="#8FC4EE" />
          ),
        ),
      )}
      <RoundedRect x={272} y={126} width={26} height={34} r={3} color="#4338CA" />
      <Path path="M285 128 V160" style="stroke" strokeWidth={1.5} color="#A5B4FC" />
      <Rect x={240} y={156} width={100} height={5} color={stone} />
    </Group>
  );
}

function House() {
  return (
    <Group>
      <Rect x={312} y={64} width={12} height={24} color="#B45309" />
      <Rect x={246} y={98} width={88} height={62} color="#FFF3DC" />
      <Rect x={322} y={98} width={12} height={62} color="#EBD5AE" />
      <Path path="M234 102 L290 58 L346 102 Z" color="#C2410C" />
      <Path path="M254 102 L290 73 L326 102 Z" color="#FFF3DC" />
      <Circle cx={290} cy={92} r={6} color="#8FC4EE" />
      {[254, 308].map((x) => (
        <Group key={x}>
          <RoundedRect x={x} y={114} width={18} height={18} r={2} color="#FFFFFF" />
          <Rect x={x + 2} y={116} width={14} height={14} color="#8FC4EE" />
          <Path path={`M${x + 9} 116 v14 M${x + 2} 123 h14`} style="stroke" strokeWidth={1.5} color="#FFFFFF" />
        </Group>
      ))}
      <RoundedRect x={280} y={118} width={20} height={42} r={3} color="#9A3412" />
      <Circle cx={296} cy={140} r={1.6} color={gold} />
      <Rect x={242} y={156} width={96} height={5} color={stone} />
    </Group>
  );
}

function Church() {
  return (
    <Group>
      <Path path="M290 28 V48 M283 34 H297" style="stroke" strokeWidth={3} strokeCap="round" color="#7C2D12" />
      <Rect x={248} y={106} width={84} height={54} color="#FFF7ED" />
      <Path path="M240 108 L262 88 H318 L340 108 Z" color="#7C3AED" />
      <Rect x={274} y={68} width={32} height={92} color="#FFF7ED" />
      <Path path="M269 70 L290 44 L311 70 Z" color="#7C3AED" />
      <Circle cx={290} cy={86} r={7} color="#8FC4EE" />
      <Path path="M280 160 V132 A10 10 0 0 1 300 132 V160 Z" color="#7C2D12" />
      <Path path="M255 142 V126 A5 5 0 0 1 265 126 V142 Z M315 142 V126 A5 5 0 0 1 325 126 V142 Z" color="#8FC4EE" />
      <Rect x={244} y={156} width={92} height={5} color={stone} />
    </Group>
  );
}

function Crate({ t }: { t: T }) {
  const nudge = useDerivedValue(() => [{ rotate: Math.sin(t.value * Math.PI * 4) * 0.015 }]);
  return (
    <Group origin={{ x: 290, y: 160 }} transform={nudge}>
      <Path path="M240 92 L254 78 H340 L330 92 Z" color="#E2B77E" />
      <Path path="M330 92 L340 78 V148 L330 160 Z" color="#A9763C" />
      <Rect x={240} y={92} width={90} height={68} color="#CB9553" />
      <Path path="M278 92 L286 78 H298 L292 92 V112 H278 Z" color="#F3DDB9" />
      <RoundedRect x={248} y={120} width={40} height={28} r={2} color="#FFFFFF" />
      <Path path="M253 128 h28 M253 134 h20" style="stroke" strokeWidth={2} strokeCap="round" color="#94A3B8" />
      <Path
        path="M254 143 v-5 M258 143 v-5 M261 143 v-5 M266 143 v-5 M270 143 v-5"
        style="stroke"
        strokeWidth={1.6}
        color="#0F172A"
      />
      <Path
        path="M308 148 V128 M301 134 L308 126 L315 134"
        style="stroke"
        strokeWidth={3}
        strokeCap="round"
        strokeJoin="round"
        color="#7A4F20"
      />
    </Group>
  );
}

/** Savings that climb. The arrow above them keeps lifting. */
function Coins({ t }: { t: T }) {
  const lift = useDerivedValue(() => [{ translateY: Math.sin(t.value * Math.PI * 4) * -3 }]);
  return (
    <Group>
      <Group transform={lift}>
        <Path
          path="M244 112 L268 94 L286 102 L326 66 M310 65 H327 V82"
          style="stroke"
          strokeWidth={5}
          strokeCap="round"
          strokeJoin="round"
          color="#059669"
        />
      </Group>
      {[
        [254, 3],
        [284, 5],
        [316, 8],
      ].map(([x, count]) =>
        Array.from({ length: count }, (_, i) => (
          <Group key={`${x}-${i}`}>
            <RoundedRect x={x - 14} y={152 - i * 8} width={28} height={9} r={4} color="#D97706" />
            <RoundedRect x={x - 14} y={151 - i * 8} width={28} height={7} r={3.5} color={gold} />
          </Group>
        )),
      )}
    </Group>
  );
}

export function Bank({ small }: { small: SkFont | null }) {
  return (
    <Group>
      <Rect x={244} y={92} width={92} height={60} color={stoneDark} />
      <Rect x={280} y={110} width={20} height={42} color={navy} />
      <Path path="M290 110 V152" style="stroke" strokeWidth={1.5} color="#4F6BC0" />
      <Circle cx={287} cy={132} r={1.4} color={gold} />
      <Circle cx={293} cy={132} r={1.4} color={gold} />
      {[248, 264, 306, 322].map((x) => (
        <Group key={x}>
          <Rect x={x} y={94} width={10} height={58} color={stone} />
          <Rect x={x + 7} y={94} width={3} height={58} color="#BFCBDD" />
          <Rect x={x - 2} y={91} width={14} height={4} color={c.ink} />
          <Rect x={x - 2} y={148} width={14} height={4} color={c.ink} />
        </Group>
      ))}
      <Rect x={238} y={74} width={104} height={17} color={stone} />
      <Path path="M234 75 L290 46 L346 75 Z" color={c.ink} />
      <Path path="M248 71 L290 50 L332 71 Z" color={stone} />
      <Circle cx={290} cy={63} r={6} color={gold} />
      <Path
        path="M292.4 61 A3 3 0 1 0 292.4 65 M290 58.6 V67.4"
        style="stroke"
        strokeWidth={1.3}
        strokeCap="round"
        color="#92400E"
      />
      {small ? <Text x={275} y={87} text="BANK" font={small} color={navy} /> : null}
      <Rect x={240} y={152} width={100} height={4} color={c.ink} />
      <Rect x={234} y={156} width={112} height={5} color={stone} />
    </Group>
  );
}

/** The prize the message promises. Its lid lifts and shines while guessing. */
function Gift({ t, mode }: { t: T; mode: Mode }) {
  const lid = useDerivedValue(() => {
    const open = mode === "guess" ? ease(t.value, 0.12, 0.24) * (1 - ease(t.value, 0.84, 0.94)) : 0;
    return [{ translateX: 10 * open }, { translateY: -20 * open }, { rotate: 0.2 * open }];
  });
  const shine = useDerivedValue(() => (mode === "guess" ? ease(t.value, 0.14, 0.26) * (1 - ease(t.value, 0.8, 0.9)) : 0));
  const rise = useDerivedValue(() => [{ translateY: Math.sin(t.value * Math.PI * 6) * 2.5 }]);
  return (
    <Group>
      <Group transform={rise} opacity={shine}>
        {[
          [262, 72, 7],
          [284, 62, 9],
          [308, 73, 7],
        ].map(([x, y, r]) => (
          <Group key={x}>
            <Circle cx={x} cy={y} r={r} color="#D97706" />
            <Circle cx={x} cy={y} r={r - 2} color={gold} />
          </Group>
        ))}
      </Group>
      <RoundedRect x={242} y={98} width={90} height={64} r={5} color="#E11D48" />
      <Rect x={318} y={98} width={14} height={64} color="#BE123C" />
      <Rect x={280} y={98} width={14} height={64} color={gold} />
      <Group origin={{ x: 334, y: 98 }} transform={lid}>
        <Path path="M287 82 C266 58 256 76 284 84 Z M287 82 C308 58 318 76 290 84 Z" color={gold} />
        <RoundedRect x={236} y={82} width={102} height={18} r={5} color="#F43F5E" />
        <Rect x={280} y={82} width={14} height={18} color="#FCD34D" />
      </Group>
    </Group>
  );
}

/* ---------- Phone and message ---------- */

const HEADER: Record<Exclude<ScamChannel, "call">, string> = { sms: navy, chat: "#0F766E", email: "#475569", social: "#6D28D9" };

/** What the phone shows: a ringing call, or the app the message came through. */
function Screen({ channel, line }: { channel: ScamChannel; line: SharedValue<number> }) {
  if (channel === "call") {
    return (
      <Group>
        <Path
          path="M27 58 A8 8 0 0 1 35 50 H73 A8 8 0 0 1 81 58 V144 A8 8 0 0 1 73 152 H35 A8 8 0 0 1 27 144 Z"
          color="#1E293B"
        />
        <RoundedRect x={44} y={53} width={20} height={4} r={2} color="#0B1020" />
        <Group opacity={line}>
          <Circle cx={54} cy={78} r={14} color="#475569" />
          <Circle cx={54} cy={74} r={4.5} color={c.ink} />
          <Path path="M45.5 87 A9 9 0 0 1 62.5 87 A14 14 0 0 1 45.5 87 Z" color={c.ink} />
        </Group>
        <RoundedRect x={40} y={98} width={28} height={3} r={1.5} color={c.ink} />
        <Circle cx={43} cy={117} r={7} color="#E11D48" />
        <Circle cx={65} cy={117} r={7} color="#10B981" />
      </Group>
    );
  }
  return (
    <Group>
      <Rect x={27} y={60} width={54} height={13} color={HEADER[channel]} />
      <Circle cx={35} cy={66.5} r={3.5} color={gold} />
      <RoundedRect x={42} y={65} width={26} height={3} r={1.5} color={c.ink} />
      <Group opacity={line}>
        {channel === "email" ? (
          <Group>
            <RoundedRect x={33} y={79} width={42} height={24} r={3} color="#FFFFFF" />
            <Path
              path="M34 80 L54 94 L74 80 M33 79 H75 V103 H33 Z"
              style="stroke"
              strokeWidth={2}
              strokeJoin="round"
              color="#475569"
            />
            <Path path="M34 111 H70 M34 118 H60" style="stroke" strokeWidth={3} strokeCap="round" color="#B8C5D9" />
          </Group>
        ) : channel === "social" ? (
          <Group>
            <RoundedRect x={31} y={78} width={46} height={30} r={4} color="#DDD6FE" />
            <Path path="M31 104 L44 91 L53 99 L62 88 L77 104 A4 4 0 0 1 73 108 H35 A4 4 0 0 1 31 104 Z" color="#8B5CF6" />
            <Path path="M54 121 C44 114 48 108 54 113 C60 108 64 114 54 121 Z" color="#F43F5E" />
          </Group>
        ) : (
          <Group>
            <RoundedRect x={31} y={79} width={42} height={24} r={6} color={channel === "chat" ? "#A7F3D0" : "#BFD0EA"} />
            <RoundedRect x={36} y={85} width={30} height={3} r={1.5} color={HEADER[channel]} />
            <RoundedRect x={36} y={92} width={22} height={3} r={1.5} color={HEADER[channel]} />
            <RoundedRect x={43} y={109} width={34} height={14} r={6} color="#D5DEEC" />
          </Group>
        )}
      </Group>
    </Group>
  );
}

type HandProps = { t: T; mode: Mode; channel: ScamChannel; loss?: string; title: SkFont | null };

function HandAndPhone({ t, mode, channel, loss, title }: HandProps) {
  // Two quick buzzes as the message lands, with a slow breath underneath.
  const hold = useDerivedValue(() => {
    const start = mode === "fooled" ? 0.33 : mode === "scam" ? 0.08 : 0.04;
    const p = (t.value - start) / 0.12;
    const buzz = mode !== "real" && mode !== "missed" && p > 0 && p < 1 ? Math.sin(p * Math.PI * 8) * (1 - p) * 0.06 : 0;
    return [{ translateY: Math.sin(t.value * Math.PI * 2) * 1.6 }, { rotate: -0.1 + buzz }];
  });
  // When fooled, the phone only turns once the money is gone.
  const turn = mode === "fooled" ? 0.38 : 0.1;
  const result = useDerivedValue(() => ease(t.value, turn, turn + 0.08) * (1 - ease(t.value, 0.95, 1)));
  // Sits higher when fooled, to leave room for the loss above the fingers.
  const markY = mode === "fooled" ? -11 : 0;
  const mark = useDerivedValue(() => [{ translateY: markY }, { scale: 0.85 + 0.15 * pop(t.value, turn + 0.02, turn + 0.14) }]);
  const line = useDerivedValue(() => 0.35 + 0.65 * ease(t.value, 0.08, 0.2));
  const tint = MODE_TINT[mode];
  const lossWidth = (loss && title?.measureText(loss).width) || 0;

  return (
    <Group origin={{ x: 54, y: 190 }} transform={hold}>
      {/* Sleeve, wrist and palm sit behind the phone. */}
      <Path path="M22 214 L28 176 H78 L88 214 Z" color={c.accent} />
      <Path path="M30 184 C20 166 20 146 26 128 H78 C90 146 86 170 76 184 Z" color={skinDark} />
      <RoundedRect x={23} y={46} width={62} height={110} r={11} color="#0B1020" />
      <RoundedRect x={27} y={50} width={54} height={102} r={8} color="#E8EEF7" />
      <RoundedRect x={44} y={53} width={20} height={4} r={2} color="#0B1020" />
      <Screen channel={channel} line={line} />
      {mode === "guess" ? null : (
        <Group opacity={result}>
          <RoundedRect x={27} y={50} width={54} height={102} r={8} color={tint} />
          <Group origin={{ x: 54, y: 92 }} transform={mark}>
            <Circle cx={54} cy={92} r={18} color={c.ink} />
            <Path
              path={
                mode === "fooled"
                  ? "M54 82 V101 M46 94 L54 102 L62 94"
                  : mode === "scam"
                    ? "M54 82 V94 M54 101 V101.5"
                    : "M46 92 L52 98 L63 86"
              }
              style="stroke"
              strokeWidth={4.5}
              strokeCap="round"
              strokeJoin="round"
              color={tint}
            />
          </Group>
          {mode === "fooled" && loss && title ? (
            <Text x={54 - lossWidth / 2} y={111} text={loss} font={title} color={c.ink} />
          ) : null}
        </Group>
      )}
      {/* Fingers wrap the far edge, the thumb rests on the glass. */}
      {[112, 125, 138, 151].map((y, i) => (
        <RoundedRect key={y} x={76 + (i === 3 ? 1 : 0)} y={y} width={16 - (i === 3 ? 3 : 0)} height={11} r={5.5} color={skin} />
      ))}
      <Path path="M27 176 C17 160 21 144 37 130" style="stroke" strokeWidth={14} strokeCap="round" color={skin} />
      <Path path="M35 128 L40 124" style="stroke" strokeWidth={6} strokeCap="round" color="#C99268" />
    </Group>
  );
}

function Bubble({ t, mode, story, title, small }: Omit<StageProps, "still" | "channel"> & { t: T }) {
  const arrive = useDerivedValue(() => {
    if (mode === "guess") {
      const p = pop(t.value, 0.08, 0.2);
      return [{ translateY: Math.sin(t.value * Math.PI * 2) * -1.5 }, { scale: 0.85 + 0.15 * p }];
    }
    const jolt = mode === "scam" && t.value > 0.08 && t.value < 0.2 ? Math.sin((t.value - 0.08) * 160) * 2.5 : 0;
    return [{ translateX: jolt }];
  });
  const opacity = useDerivedValue(() => (mode === "guess" ? ease(t.value, 0.08, 0.14) * (1 - ease(t.value, 0.95, 1)) : 1));
  const edge = useDerivedValue(() => (mode === "guess" ? 0 : ease(t.value, 0.1, 0.18) * (1 - ease(t.value, 0.95, 1))));
  const shape = "M112 12 H226 Q238 12 238 24 V50 Q238 62 226 62 H118 L98 74 L103 56 Q100 54 100 50 V24 Q100 12 112 12 Z";

  return (
    <Group origin={{ x: 100, y: 70 }} transform={arrive} opacity={opacity}>
      <Path path={shape} color={c.ink} />
      <Path path={shape} style="stroke" strokeWidth={1.5} color="#5B9CC2" />
      <Path path={shape} style="stroke" strokeWidth={3} color={MODE_TINT[mode]} opacity={edge} />
      {story.from === "bank" ? (
        <Group>
          <Circle cx={120} cy={37} r={13} color={navy} />
          <Path
            path="M112 35 L120 29 L128 35 Z M113 42 h14 v2.5 h-14 Z M114.5 36 h2.5 v5 h-2.5 Z M118.8 36 h2.5 v5 h-2.5 Z M123 36 h2.5 v5 h-2.5 Z"
            color={gold}
          />
        </Group>
      ) : story.from === "wallet" ? (
        <Group>
          <Circle cx={120} cy={37} r={13} color="#0F766E" />
          <RoundedRect x={112} y={31} width={16} height={12} r={2.5} color={c.ink} />
          <RoundedRect x={121} y={35} width={8} height={4.5} r={2} color={gold} />
        </Group>
      ) : story.from === "company" ? (
        <Group>
          <Circle cx={120} cy={37} r={13} color="#4338CA" />
          <Path path="M113 35 V39 H116 L125 44 V30 L116 35 Z M127 34 H129 V40 H127 Z" color={c.ink} />
        </Group>
      ) : (
        <Group clip={rrect(rect(107, 24, 26, 26), 13, 13)}>
          <Rect x={107} y={24} width={26} height={26} color="#64748B" />
          <Circle cx={120} cy={34} r={5} color={c.ink} />
          <Circle cx={120} cy={51} r={9.5} color={c.ink} />
        </Group>
      )}
      {title ? <Text x={139} y={35} text={story.title} font={title} color="#0F172A" /> : null}
      {small ? <Text x={139} y={50} text={story.detail} font={small} color="#475569" /> : null}
    </Group>
  );
}

/** What the message claims, acted out: an arc between the far side of the street and the phone. */
function Parcel({ t, text, pays, small }: { t: T; text: string; pays?: boolean; small: SkFont | null }) {
  const move = useDerivedValue(() => {
    const p = interpolate(t.value, [0.3, 0.75], [0, 1], "clamp");
    const eased = p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
    const q = pays ? 1 - eased : eased;
    return [
      { translateX: 262 - 150 * q },
      { translateY: 130 - Math.sin(q * Math.PI) * 32 },
      { rotate: Math.sin(q * Math.PI * 2) * -0.14 },
    ];
  });
  const opacity = useDerivedValue(() => interpolate(t.value, [0.28, 0.34, 0.72, 0.8], [0, 1, 1, 0], "clamp"));
  return (
    <Group transform={move} opacity={opacity}>
      <Note text={text} small={small} />
    </Group>
  );
}

/** Pulled out of the phone and into the thief's sack. */
export function SnatchedNote({ t, text, small }: { t: T; text: string; small: SkFont | null }) {
  const move = useDerivedValue(() => {
    const p = ease(t.value, 0.34, 0.47);
    return [
      { translateX: 58 + 100 * p },
      { translateY: 104 - Math.sin(p * Math.PI) * 26 + 18 * p },
      { rotate: p * 0.5 },
      { scale: 1 - 0.45 * p },
    ];
  });
  const opacity = useDerivedValue(() => interpolate(t.value, [0.33, 0.35, 0.44, 0.48], [0, 1, 1, 0], "clamp"));
  return (
    <Group transform={move} opacity={opacity}>
      <Note text={text} small={small} />
    </Group>
  );
}

function Note({ text, small }: { text: string; small: SkFont | null }) {
  const width = (small?.measureText(text).width ?? 42) + 18;
  return (
    <Group>
      <RoundedRect x={-width / 2} y={-12} width={width} height={24} r={6} color={violet} />
      <RoundedRect x={-width / 2 + 3} y={-9} width={width - 6} height={18} r={4} style="stroke" strokeWidth={1} color="#DDD6FE" />
      {small ? <Text x={-width / 2 + 9} y={4} text={text} font={small} color="#FFFFFF" /> : null}
    </Group>
  );
}

/* ---------- Characters. Both are drawn standing on 0,0. ---------- */

/** A limb that swings from its joint. */
function Swing({ x, y, angle, children }: { x: number; y: number; angle: SharedValue<number>; children: ReactNode }) {
  const transform = useDerivedValue(() => [{ translateX: x }, { translateY: y }, { rotate: angle.value }]);
  return <Group transform={transform}>{children}</Group>;
}

const CLOTHES: Partial<Record<StoryPlace, string>> = {
  shop: "#0F766E",
  office: "#4338CA",
  house: "#C2410C",
  church: "#7C3AED",
  coins: "#B45309",
};

export function Teller({ t, sad, place, title }: { t: T; sad: boolean; place: StoryPlace; title: SkFont | null }) {
  const cloth = CLOTHES[place] ?? navy;
  // In from the right edge with a small overshoot, waves, then ducks back out.
  const walk = useDerivedValue(() => {
    const inP = pop(t.value, 0.06, 0.22);
    const outP = t.value > 0.92 ? ((t.value - 0.92) / 0.08) ** 2 : 0;
    const hop = !sad && t.value > 0.24 && t.value < 0.44 ? Math.abs(Math.sin(((t.value - 0.24) / 0.2) * Math.PI * 2)) * 7 : 0;
    return [
      { translateX: 390 - 188 * inP + 188 * outP },
      { translateY: 188 - hop },
      { rotate: (1 - inP) * -0.18 },
      { scale: 1.12 },
    ];
  });
  // Pleased: a wave. Puzzled: both arms lift into a shrug, twice.
  const shrug = useDerivedValue(() => ease(t.value, 0.22, 0.3) * (0.8 + 0.2 * Math.cos(t.value * Math.PI * 2 * 4)));
  const wave = useDerivedValue(() => (sad ? 0.2 + shrug.value * 1.15 : 2.5 + Math.sin(t.value * Math.PI * 2 * 7) * 0.32));
  const rest = useDerivedValue(() => (sad ? -0.2 - shrug.value * 1.15 : 0.18 + Math.sin(t.value * Math.PI * 2 * 2) * 0.05));
  const shake = useDerivedValue(() => [
    { translateX: sad && t.value > 0.4 && t.value < 0.75 ? Math.sin((t.value - 0.4) * Math.PI * 2 * (4 / 0.35)) * 2 : 0 },
  ]);
  const ask = useDerivedValue(() => [{ scale: 0.85 + 0.15 * pop(t.value, 0.26, 0.38) }]);
  const askOpacity = useDerivedValue(() => ease(t.value, 0.26, 0.32) * (1 - ease(t.value, 0.88, 0.92)));
  const blink = useDerivedValue(() => [{ scaleY: t.value > 0.6 && t.value < 0.625 ? 0.15 : 1 }]);

  return (
    <Group transform={walk}>
      <Path path="M-6 -34 L-7 -3 M6 -34 L7 -3" style="stroke" strokeWidth={9} strokeCap="round" color="#1E293B" />
      <Path path="M-14 0 Q-14 -6 -3 -5 V0 Z M14 0 Q14 -6 3 -5 V0 Z" color="#0B1020" />
      <Swing x={13} y={-60} angle={rest}>
        <Path path="M0 0 L-1 22" style="stroke" strokeWidth={8} strokeCap="round" color={cloth} />
        <Circle cx={-1} cy={28} r={4.5} color={skin} />
      </Swing>
      <Path path="M-16 -58 Q-15 -67 -5 -68 H5 Q15 -67 16 -58 L14 -28 H-14 Z" color={cloth} />
      <Path path="M-6 -68 L0 -46 L6 -68 Z" color={c.ink} />
      {place === "bank" || place === "office" ? (
        <Group>
          <Path path="M-2.5 -66 H2.5 L1.5 -62 L3 -50 L0 -46 L-3 -50 L-1.5 -62 Z" color={c.accent} />
          <RoundedRect x={5} y={-54} width={8} height={5} r={1} color={gold} />
        </Group>
      ) : null}
      <Rect x={-3.5} y={-73} width={7} height={8} color={skinDark} />
      <Group transform={shake}>
        <Circle cx={0} cy={-83} r={13} color={skin} />
        <Path path="M-13.5 -83 C-15 -101 15 -101 13.5 -83 C10 -91 -2 -92 -13.5 -83 Z" color="#1C1917" />
        <Group origin={{ x: 0, y: -82 }} transform={blink}>
          <Circle cx={-4.5} cy={-82} r={1.7} color="#0B1020" />
          <Circle cx={4.5} cy={-82} r={1.7} color="#0B1020" />
        </Group>
        {sad ? (
          <Path
            path="M-4.5 -74 Q0 -78 4.5 -74 M-7.5 -86 L-2.5 -87.5 M7.5 -86 L2.5 -87.5"
            style="stroke"
            strokeWidth={1.7}
            strokeCap="round"
            color="#0B1020"
          />
        ) : (
          <Path path="M-5.5 -77.5 Q0 -70 5.5 -77.5 Z" color={c.ink} />
        )}
      </Group>
      {sad ? (
        <Group origin={{ x: 25, y: -90 }} transform={ask} opacity={askOpacity}>
          <Circle cx={25} cy={-90} r={10} color={gold} />
          {title ? <Text x={21.5} y={-85.5} text="?" font={title} color="#78350F" /> : null}
        </Group>
      ) : null}
      <Swing x={-13} y={-60} angle={wave}>
        <Path path="M0 0 L0 22" style="stroke" strokeWidth={8} strokeCap="round" color={cloth} />
        <Circle cx={0} cy={28} r={5} color={skin} />
        <Path path="M-3 31 L-5 35 M0 32 V37 M3 31 L5 35" style="stroke" strokeWidth={2.6} strokeCap="round" color={skin} />
      </Swing>
    </Group>
  );
}

const RUN_START = 0.12;
const RUN_END = 0.76;

/** Where the thief is. Off the right edge at the start, off the left edge at the end. */
function thiefX(t: number) {
  "worklet";
  const p = Math.min(1, Math.max(0, (t - RUN_START) / (RUN_END - RUN_START)));
  // Slows for a sly look mid-stage, then bolts.
  return interpolate(p, [0, 0.36, 0.56, 1], [400, 218, 178, -70]);
}

/** Runs up to the phone, stops to grab, then turns and runs back the way they came. */
function snatchX(t: number) {
  "worklet";
  return interpolate(t, [0.08, 0.32, 0.48, 0.84], [400, 128, 128, 420], "clamp");
}

/** `flee` crosses the street dropping notes, `snatch` and `blocked` come and turn back, `caged` stays put. */
type Act = "flee" | "snatch" | "blocked" | "caged";

function actX(act: Act, t: number) {
  "worklet";
  if (act === "caged") return 296;
  if (act === "flee") return thiefX(t);
  // A shield stops the thief further from the money.
  return snatchX(t) + (act === "blocked" ? 66 : 0);
}

export function Thief({ t, act, small }: { t: T; act: Act; small: SkFont | null }) {
  const turns = act === "snatch" || act === "blocked";
  const x = useDerivedValue(() => actX(act, t.value));
  const stride = useDerivedValue(() => (act === "caged" ? 0 : Math.sin(((400 - x.value) / 34) * Math.PI)));
  // Faces left on the way in, right once the money is in the sack.
  const facing = useDerivedValue(() => (turns ? interpolate(t.value, [0.46, 0.5], [1, -1], "clamp") : 1));
  const run = useDerivedValue(() => [
    { translateX: x.value },
    { translateY: 188 - Math.abs(stride.value) * 5 },
    { scaleX: 1.08 * facing.value },
    { scaleY: 1.08 },
    { rotate: act === "caged" ? Math.sin(t.value * Math.PI * 12) * 0.03 : -0.16 },
  ]);
  const front = useDerivedValue(() => stride.value * 0.85);
  const back = useDerivedValue(() => stride.value * -0.85);
  const arm = useDerivedValue(() => {
    const reach = turns ? interpolate(t.value, [0.28, 0.34, 0.42, 0.48], [0, 1, 1, 0], "clamp") : 0;
    return (0.5 + stride.value * 0.7) * (1 - reach) + 1.1 * reach;
  });
  // The sack is thin until it has your money in it.
  const fill = useDerivedValue(() => [
    { scale: act === "blocked" || act === "caged" ? 0.7 : act === "snatch" ? 0.7 + 0.3 * pop(t.value, 0.44, 0.52) : 1 },
  ]);
  const unflip = useDerivedValue(() => [{ scaleX: facing.value < 0 ? -1 : 1 }]);
  // The sack drags a beat behind the body.
  const sack = useDerivedValue(() => {
    const late = actX(act, t.value - 0.012);
    return Math.sin(((400 - late) / 34) * Math.PI) * 0.14;
  });

  return (
    <Group>
      {act !== "flee" ? null : [0, 1, 2, 3, 4].map((i) => <DroppedNote key={i} t={t} index={i} />)}
      <Group transform={run}>
        <Swing x={3} y={-32} angle={back}>
          <Leg color="#0B1020" />
        </Swing>
        <Swing x={8} y={-60} angle={sack}>
          <Group transform={fill}>
            <Path path="M4 -4 C14 -18 38 -12 38 8 C38 26 12 28 6 14 C2 6 2 0 4 -4 Z" color="#B98A4E" />
            <Path path="M8 -5 C16 -13 30 -9 33 0" style="stroke" strokeWidth={2} strokeCap="round" color="#D9AE74" />
            {/* Mirrored back, so the label still reads after the thief turns round. */}
            <Group origin={{ x: 22, y: 8 }} transform={unflip}>
              {small ? <Text x={10} y={12} text="GHS" font={small} color="#4A2F10" /> : null}
            </Group>
          </Group>
          <Path path="M4 -5 L-8 -2" style="stroke" strokeWidth={5} strokeCap="round" color="#8F6733" />
        </Swing>
        <Swing x={-3} y={-32} angle={front}>
          <Leg color="#1E293B" />
        </Swing>
        <Group clip={rrect(rect(-13, -64, 26, 36), 9, 9)}>
          <Rect x={-13} y={-64} width={26} height={36} color="#0F172A" />
          {[-59, -50, -41, -32].map((y) => (
            <Rect key={y} x={-13} y={y} width={26} height={4} color={c.ink} />
          ))}
        </Group>
        <Circle cx={-3} cy={-76} r={13} color={skin} />
        <Path path="M-16.5 -79 C-17 -97 11 -97 10.5 -79 Z" color="#334155" />
        <RoundedRect x={-18} y={-82} width={30} height={5} r={2.5} color="#475569" />
        <RoundedRect x={-16} y={-77} width={25} height={7.5} r={3.5} color="#0B1020" />
        <Circle cx={-11} cy={-73.2} r={2.3} color={c.ink} />
        <Circle cx={-3} cy={-73.2} r={2.3} color={c.ink} />
        <Circle cx={-11.7} cy={-73.2} r={1} color="#0B1020" />
        <Circle cx={-3.7} cy={-73.2} r={1} color="#0B1020" />
        <Path path="M-12 -67.5 Q-7 -63.5 -1 -68.5" style="stroke" strokeWidth={1.8} strokeCap="round" color="#0B1020" />
        <Swing x={-6} y={-57} angle={arm}>
          <Path path="M0 0 L2 12 L-8 19" style="stroke" strokeWidth={7} strokeCap="round" strokeJoin="round" color="#1E293B" />
          <Circle cx={-10} cy={20} r={4.5} color={skin} />
        </Swing>
      </Group>
    </Group>
  );
}

function Leg({ color }: { color: string }) {
  return (
    <Group>
      <Path path="M0 0 L-3 15 L2 28" style="stroke" strokeWidth={8} strokeCap="round" strokeJoin="round" color={color} />
      <Path path="M-9 33 Q-9 26 0 26 H6 V33 Z" color={c.danger} />
    </Group>
  );
}

/** A banknote that slips out of the sack as the thief passes, then flutters to the road. */
function DroppedNote({ t, index }: { t: T; index: number }) {
  const start = 0.27 + index * 0.09;
  const move = useDerivedValue(() => {
    const p = interpolate(t.value, [start, start + 0.24], [0, 1], "clamp");
    return [
      { translateX: thiefX(start) + 34 + Math.sin(p * 9 + index) * 7 * (1 - p) + p * 10 },
      { translateY: 122 - Math.sin(Math.min(1, p * 2.4) * Math.PI) * 12 + p * p * 62 },
      { rotate: Math.sin(p * 8 + index) * 0.7 * (1 - p) + (index % 2 ? 0.12 : -0.12) },
    ];
  });
  const opacity = useDerivedValue(() => (t.value < start ? 0 : 1 - ease(t.value, 0.9, 0.98)));
  return (
    <Group transform={move} opacity={opacity}>
      <RoundedRect x={-10} y={-6} width={20} height={12} r={2} color={violet} />
      <Circle cx={0} cy={0} r={3.2} color="#DDD6FE" />
    </Group>
  );
}

export function Confetti({ t }: { t: T }) {
  return (
    <Group>
      {Array.from({ length: 26 }, (_, i) => (
        <Piece key={i} t={t} index={i} />
      ))}
    </Group>
  );
}

function Piece({ t, index }: { t: T; index: number }) {
  // Fixed scatter from the index, so every loop and every render match. Bursts from both sides of the teller.
  const side = index % 2 ? 1 : -1;
  const drift = side * (14 + ((index * 37) % 90));
  const lift = 55 + ((index * 53) % 60);
  const spin = 3 + (index % 5);
  const start = 0.2 + (index % 4) * 0.012;
  const move = useDerivedValue(() => {
    const p = interpolate(t.value, [start, start + 0.5], [0, 1], "clamp");
    const out = 1 - (1 - p) ** 3;
    return [
      { translateX: 205 + drift * out + Math.sin(p * 10 + index) * 4 },
      { translateY: 118 - lift * Math.sin(Math.min(1, p * 1.6) * (Math.PI / 2)) + p * p * 150 },
      { rotate: p * spin * side * 2 },
    ];
  });
  const opacity = useDerivedValue(() => (t.value < start ? 0 : 1 - ease(t.value, start + 0.4, start + 0.5)));
  const color = CONFETTI[index % CONFETTI.length];
  return (
    <Group transform={move} opacity={opacity}>
      {index % 3 ? (
        <RoundedRect x={-3} y={-2} width={7} height={4} r={1} color={color} />
      ) : (
        <Circle cx={0} cy={0} r={2.6} color={color} />
      )}
    </Group>
  );
}
