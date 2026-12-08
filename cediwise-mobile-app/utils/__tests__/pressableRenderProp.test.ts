import { resolvePressableRenderProp } from "../pressableRenderProp";
import type { PressableStateCallbackType } from "react-native";

const idleState: PressableStateCallbackType = { pressed: false, hovered: false };
const pressedState: PressableStateCallbackType = { pressed: true, hovered: false };

describe("resolvePressableRenderProp", () => {
  it("preserves static children and styles", () => {
    const value = { opacity: 0.8 };
    expect(resolvePressableRenderProp(value, idleState)).toBe(value);
  });

  it("resolves a style callback from the current pressed state", () => {
    const style = jest.fn(({ pressed }: PressableStateCallbackType) => ({
      opacity: pressed ? 0.5 : 1,
    }));

    expect(resolvePressableRenderProp(style, idleState)).toEqual({ opacity: 1 });
    expect(resolvePressableRenderProp(style, pressedState)).toEqual({ opacity: 0.5 });
    expect(style).toHaveBeenNthCalledWith(1, idleState);
    expect(style).toHaveBeenNthCalledWith(2, pressedState);
  });

  it("resolves a child render prop from the current pressed state", () => {
    const children = jest.fn(({ pressed }: PressableStateCallbackType) =>
      pressed ? "Pressed" : "Idle",
    );

    expect(resolvePressableRenderProp(children, idleState)).toBe("Idle");
    expect(resolvePressableRenderProp(children, pressedState)).toBe("Pressed");
  });
});
