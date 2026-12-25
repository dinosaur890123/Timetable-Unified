import { useSyncExternalStore } from "react";
import { readClock } from "@/lib/client/clock";

/**
 * The time someone has dragged the ring to, or null when it's following the clock. Kept outside React so that dragging only
 * renders the words and rows that change.
 */
let at: number | null = null;
let tween = 0;
const listeners = new Set<() => void>();
const set = (next: number | null) => {
  if (next === at) return;
  at = next;
  listeners.forEach((tell) => tell());
};

export const scrubbedTo = () => at;
export const subscribeScrub = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
export const scrubTo = (minutes: number) => {
  cancelAnimationFrame(tween);
  set(minutes);
};

/** Lets go: the time runs back to now, or to `home`, and then the clock has it again. */
export const letGo = (home: number | null = null) => {
  cancelAnimationFrame(tween);
  if (at === null) return;
  const from = at;
  const to = () => home ?? readClock().minutes;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return set(null);
  const start = performance.now();
  const length = Math.min(520, 220 + Math.abs(to() - from) * 1.2);
  const run = (now: number) => {
    const x = Math.min(1, (now - start) / length);
    if (x >= 1) return set(null);
    set(from + (to() - from) * (1 - (1 - x) ** 3));
    tween = requestAnimationFrame(run);
  };
  tween = requestAnimationFrame(run);
};
export const dropScrub = () => {
  cancelAnimationFrame(tween);
  set(null);
};

export const useScrub = <T extends string | number | boolean | null>(read: (minutes: number | null) => T): T =>
  useSyncExternalStore(subscribeScrub, () => read(at), () => read(null));
