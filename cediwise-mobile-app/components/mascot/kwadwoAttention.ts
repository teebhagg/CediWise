import { useCallback, useEffect, useRef, type RefObject } from "react";

/** The part of a text input Kwadwo needs in order to look at it. */
type Measurable = { measureInWindow: (done: (x: number, y: number, width: number, height: number) => void) => void };
type Watched = { input: Measurable; length: number };

let watched: Watched | null = null;
const listeners = new Set<() => void>();
const announce = () => listeners.forEach((listener) => listener());

export const getWatchedInput = () => watched;

export function subscribeToWatchedInput(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function watchInput(input: Measurable, length: number) {
  watched = { input, length };
  announce();
}

export function stopWatching(input: Measurable | null) {
  // Moving between fields focuses the next one before the last one blurs.
  if (!watched || watched.input !== input) return;
  watched = null;
  announce();
}

/** Call these from a text input so any Kwadwo on screen looks at it while it is in use. */
export function useKwadwoWatch(ref: RefObject<Measurable | null>) {
  const seen = useRef<Measurable | null>(null);
  const focus = useCallback((length: number) => {
    seen.current = ref.current;
    if (seen.current) watchInput(seen.current, length);
  }, [ref]);
  const type = useCallback((length: number) => {
    if (watched && watched.input === seen.current) watchInput(watched.input, length);
  }, []);
  const blur = useCallback(() => stopWatching(seen.current), []);
  useEffect(() => blur, [blur]);
  return { focus, type, blur };
}
