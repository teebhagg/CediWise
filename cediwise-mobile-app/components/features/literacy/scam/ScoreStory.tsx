import { Circle, Group, Path, Rect, RoundedRect, useFont } from "@shopify/react-native-skia";
import { interpolate, useDerivedValue, useReducedMotion } from "react-native-reanimated";

import { Backdrop, Bank, Confetti, ease, gold, pop, Scene, SnatchedNote, Teller, Thief, useLoop, type T } from "./MessageStory";
import { c } from "./theme";

type Outcome = "flawless" | "passed" | "slipped";

const LABEL: Record<Outcome, string> = {
  flawless: "Your safe is full, the thief is locked in a cage and a bank worker celebrates with confetti.",
  passed: "A shield stops the thief from reaching your safe, and the thief runs away.",
  slipped: "The thief takes money from your safe and runs off with it.",
};

/** The level told as one scene. Every right answer is a coin in the safe. */
export function ScoreStory({ score, passed }: { score: number; passed: boolean }) {
  const outcome: Outcome = score >= 10 ? "flawless" : passed ? "passed" : "slipped";
  const t = useLoop(useReducedMotion(), 5000, 0.4);
  const title = useFont(require("../../../../assets/fonts/Figtree-Bold.ttf"), 13);
  const small = useFont(require("../../../../assets/fonts/Figtree-Bold.ttf"), 11);

  return (
    <Scene label={LABEL[outcome]}>
      <Backdrop t={t} />
      {outcome === "flawless" ? null : <Bank small={small} />}
      <Safe t={t} coins={score} />
      {outcome === "flawless" ? (
        <Group>
          <Trophy t={t} />
          <Thief t={t} act="caged" small={small} />
          <Cage t={t} />
          <Confetti t={t} />
          <Teller t={t} sad={false} place="bank" title={title} />
        </Group>
      ) : null}
      {outcome === "passed" ? (
        <Group>
          <Thief t={t} act="blocked" small={small} />
          <Shield t={t} />
        </Group>
      ) : null}
      {outcome === "slipped" ? (
        <Group>
          <Thief t={t} act="snatch" small={small} />
          <SnatchedNote t={t} text="GHS" small={small} />
        </Group>
      ) : null}
    </Scene>
  );
}

function Safe({ t, coins }: { t: T; coins: number }) {
  return (
    <Group>
      <Path path="M24 84 L8 92 V166 L24 160 Z" color="#64748B" />
      <Circle cx={16} cy={126} r={4} color={gold} />
      <Rect x={32} y={158} width={12} height={8} color="#1E293B" />
      <Rect x={90} y={158} width={12} height={8} color="#1E293B" />
      <RoundedRect x={24} y={82} width={86} height={78} r={7} color="#475569" />
      <RoundedRect x={31} y={89} width={72} height={64} r={4} color="#1E293B" />
      {Array.from({ length: Math.min(coins, 10) }, (_, i) => (
        <SafeCoin key={i} t={t} index={i} />
      ))}
    </Group>
  );
}

/** Coins drop in one after another, in two stacks of five. */
function SafeCoin({ t, index }: { t: T; index: number }) {
  const start = 0.02 + index * 0.02;
  const x = 37 + (index % 2) * 32;
  const y = 142 - Math.floor(index / 2) * 11;
  const drop = useDerivedValue(() => [{ translateY: -14 * (1 - pop(t.value, start, start + 0.08)) }]);
  const opacity = useDerivedValue(() => ease(t.value, start, start + 0.04) * (1 - ease(t.value, 0.95, 1)));
  return (
    <Group transform={drop} opacity={opacity}>
      <RoundedRect x={x} y={y} width={28} height={11} r={5} color="#D97706" />
      <RoundedRect x={x} y={y} width={28} height={8.5} r={4.2} color={gold} />
    </Group>
  );
}

function Shield({ t }: { t: T }) {
  // Lands before the thief arrives, takes the knock, then holds.
  const move = useDerivedValue(() => {
    const knock = t.value > 0.31 && t.value < 0.45 ? Math.sin((t.value - 0.31) * 110) * 5 * (1 - (t.value - 0.31) / 0.14) : 0;
    return [{ translateX: -knock }, { scale: 0.8 + 0.2 * pop(t.value, 0.08, 0.2) }];
  });
  const opacity = useDerivedValue(() => ease(t.value, 0.08, 0.13) * (1 - ease(t.value, 0.95, 1)));
  const sparks = useDerivedValue(() => interpolate(t.value, [0.31, 0.33, 0.4, 0.46], [0, 1, 1, 0], "clamp"));
  const spread = useDerivedValue(() => [{ scale: 0.7 + 0.4 * ease(t.value, 0.31, 0.44) }]);
  return (
    <Group>
      <Group origin={{ x: 130, y: 122 }} transform={move} opacity={opacity}>
        <Path path="M130 84 L158 94 V120 C158 142 144 154 130 160 C116 154 102 142 102 120 V94 Z" color={c.ink} />
        <Path path="M130 90 L152 98 V120 C152 138 141 148 130 153 C119 148 108 138 108 120 V98 Z" color="#059669" />
        <Path
          path="M119 121 L127 129 L142 112"
          style="stroke"
          strokeWidth={6}
          strokeCap="round"
          strokeJoin="round"
          color={c.ink}
        />
      </Group>
      <Group origin={{ x: 156, y: 112 }} transform={spread} opacity={sparks}>
        <Path
          path="M160 92 L168 80 M168 100 L181 93 M156 88 L155 75"
          style="stroke"
          strokeWidth={4}
          strokeCap="round"
          color={gold}
        />
      </Group>
    </Group>
  );
}

/** Drops over the thief at the start and lifts away as the loop ends. */
function Cage({ t }: { t: T }) {
  const drop = useDerivedValue(() => [{ translateY: -170 * (1 - pop(t.value, 0.02, 0.14) + ease(t.value, 0.95, 1)) }]);
  return (
    <Group transform={drop}>
      <Path path="M298 72 V60" style="stroke" strokeWidth={5} strokeCap="round" color="#334155" />
      <RoundedRect x={256} y={70} width={84} height={10} r={4} color="#334155" />
      {[262, 280, 298, 316, 334].map((x) => (
        <Path key={x} path={`M${x} 78 V188`} style="stroke" strokeWidth={4} color="#475569" />
      ))}
      <RoundedRect x={256} y={184} width={84} height={9} r={4} color="#334155" />
    </Group>
  );
}

function Trophy({ t }: { t: T }) {
  const land = useDerivedValue(() => [{ scale: 0.6 + 0.4 * pop(t.value, 0.24, 0.36) }]);
  const opacity = useDerivedValue(() => ease(t.value, 0.24, 0.29) * (1 - ease(t.value, 0.95, 1)));
  return (
    <Group origin={{ x: 67, y: 82 }} transform={land} opacity={opacity}>
      <Path path="M52 42 H42 C42 56 50 60 58 60 M82 42 H92 C92 56 84 60 76 60" style="stroke" strokeWidth={4} color="#D97706" />
      <Path path="M50 36 H84 C84 54 78 64 67 66 C56 64 50 54 50 36 Z" color={gold} />
      <Path path="M56 40 C56 50 58 56 62 60" style="stroke" strokeWidth={3} strokeCap="round" color="#FEF3C7" />
      <Rect x={64} y={65} width={6} height={9} color="#D97706" />
      <RoundedRect x={54} y={73} width={26} height={9} r={2} color="#92400E" />
    </Group>
  );
}
