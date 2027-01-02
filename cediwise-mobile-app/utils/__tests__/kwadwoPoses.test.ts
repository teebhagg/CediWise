import { KWADWO_BODY_PATH, KWADWO_CENTRE, KWADWO_POSES, KWADWO_RADIUS } from "@/components/mascot/kwadwoPoses";

const LEFT = KWADWO_CENTRE - KWADWO_RADIUS;
const RIGHT = KWADWO_CENTRE + KWADWO_RADIUS;

describe("Kwadwo", () => {
  it("fills the icon's square and closes the outline", () => {
    const points = [...KWADWO_BODY_PATH.matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    for (const axis of [0, 1]) {
      const values = points.map((point) => point[axis]);
      expect(Math.min(...values)).toBeCloseTo(LEFT, 1);
      expect(Math.max(...values)).toBeCloseTo(RIGHT, 1);
    }
    expect(KWADWO_BODY_PATH.endsWith("Z")).toBe(true);
  });

  it.each(Object.entries(KWADWO_POSES))("keeps both eyes apart and on the body when %s", (_mood, { eyes }) => {
    const [left, right] = eyes;
    expect(left.x + left.w / 2).toBeLessThan(right.x - right.w / 2);
    for (const eye of eyes) {
      expect(eye.x - eye.w / 2).toBeGreaterThan(LEFT + 10);
      expect(eye.x + eye.w / 2).toBeLessThan(RIGHT - 10);
      expect(eye.y - eye.h / 2).toBeGreaterThan(LEFT + 10);
      expect(eye.y + eye.h / 2).toBeLessThan(RIGHT - 10);
    }
  });
});
