import { nowIn, type Block, type RingState } from "@/lib/client/day";

/**
 * What the ring says. It always has five arcs, like the logo, and between them they hold the student's real classes. The gaps
 * between arcs are everything else: breaks, Hive, and the few minutes it takes to change rooms.
 */

export type Arc = { start: number; end: number; free: boolean };
export type ArcLook = {
  /** 0 is unlit, 1 is happening now. Finished arcs sit in between. */
  lit: number;
  /** How far round the arc the light reaches. Past 1 is all of it. */
  elapsed: number;
  /** How bright the unlit grains are. */
  level: number;
  /** How far the grains have drifted out of line. */
  loose: number;
};
export type RingLook = { arcs: ArcLook[]; honey: number };

const FIVE = [0, 1, 2, 3, 4] as const;
/** Half an arc, and half the way between two, in degrees. */
const HALF = 29.2;
/** How long before the first bell and after the last the dial covers. */
const MARGIN = 25;
const ALL = 1.02;
/** What a finished class keeps: clearly lit, and clearly not what's on now. */
const DONE = 0.33;

/** The day's classes as exactly five: long ones are halved and short neighbours share, until it fits. */
export const fiveArcs = (blocks: Block[], known: boolean): Arc[] | null => {
  const arcs: Arc[] = blocks.filter((b) => b.kind === "class").map((b) => ({ start: b.start, end: b.end, free: known && !b.lesson }));
  if (!arcs.length) return null;
  const length = (a: Arc) => a.end - a.start;
  while (arcs.length < 5) {
    const i = arcs.reduce((best, a, n) => (length(a) > length(arcs[best]) ? n : best), 0);
    const { start, end, free } = arcs[i];
    const middle = (start + end) / 2;
    arcs.splice(i, 1, { start, end: middle, free }, { start: middle, end, free });
  }
  while (arcs.length > 5) {
    let i = 0;
    for (let n = 1; n < arcs.length - 1; n++) if (arcs[n + 1].end - arcs[n].start < arcs[i + 1].end - arcs[i].start) i = n;
    const [a, b] = arcs.slice(i, i + 2);
    arcs.splice(i, 2, { start: a.start, end: b.end, free: a.free && b.free });
  }
  return arcs;
};

/** Which arc a time falls in, or -1. */
export const arcAt = (arcs: Arc[], minutes: number) => arcs.findIndex((a) => minutes >= a.start && minutes < a.end);

const stops = (arcs: Arc[]): [number, number][] => [
  [arcs[0].start - MARGIN, 0],
  ...arcs.flatMap((a, i): [number, number][] => [[a.start, 36 + 72 * i - HALF], [a.end, 36 + 72 * i + HALF]]),
  [arcs[4].end + MARGIN, 360],
];
const between = (points: [number, number][], value: number, from: 0 | 1): number => {
  const to = from === 0 ? 1 : 0;
  const last = points.length - 1;
  if (value <= points[0][from]) return points[0][to];
  if (value >= points[last][from]) return points[last][to];
  // Halves of one long class touch, so skip stops with nothing between them.
  const i = points.findIndex((p, n) => n > 0 && value < p[from]);
  const [a, b] = [points[i - 1], points[i]];
  return b[from] === a[from] ? b[to] : a[to] + ((b[to] - a[to]) * (value - a[from])) / (b[from] - a[from]);
};
/** Clockwise degrees from the top. */
export const timeToAngle = (arcs: Arc[], minutes: number) => between(stops(arcs), minutes, 0);
export const angleToTime = (arcs: Arc[], degrees: number) => between(stops(arcs), degrees, 1);
export const dayRange = (arcs: Arc[]) => ({ from: arcs[0].start - MARGIN, to: arcs[4].end + MARGIN });

const QUIET: ArcLook = { lit: 0, elapsed: ALL, level: 0.6, loose: 0 };
const five = (look: (i: number) => ArcLook): ArcLook[] => FIVE.map(look);

/** A day at one moment. */
export const lookAt = (blocks: Block[], arcs: Arc[], known: boolean, minutes: number): RingLook => {
  const { phase } = nowIn(blocks, minutes, known);
  const live = arcAt(arcs, minutes);
  const passed = arcs.filter((a) => a.end <= minutes).length;
  const easy = phase === "break" ? 0.34 : 0;
  return {
    honey: phase === "home" ? 1 : 0,
    arcs: five((i) => {
      const loose = Math.max(easy, arcs[i].free ? 0.5 : 0);
      if (i === live) {
        const { start, end: until } = arcs[i];
        return { lit: 1, elapsed: (minutes - start) / (until - start), level: 0.8, loose };
      }
      return i < passed ? { lit: DONE, elapsed: ALL, level: 0.8, loose } : { ...QUIET, loose };
    }),
  };
};

export const lookOf = (ring: RingState, minutes: number): RingLook => {
  if (ring.kind === "day") {
    const arcs = fiveArcs(ring.blocks, ring.known);
    if (arcs) return ring.live ? lookAt(ring.blocks, arcs, ring.known, minutes) : { honey: 0, arcs: five((i) => ({ ...QUIET, loose: arcs[i].free ? 0.5 : 0 })) };
  }
  // A break is a dial too: it fills as the holidays go by.
  if (ring.kind === "holidays") {
    return {
      honey: 0,
      arcs: five((i) => {
        const part = Math.min(1, Math.max(0, ring.fraction * 5 - i));
        return { lit: part > 0 ? 0.55 : 0, elapsed: part >= 1 ? ALL : part, level: 0.76, loose: 0.36 };
      }),
    };
  }
  // The last bell: for a little while the whole ring is lit.
  if (ring.kind === "rest" && ring.bell !== undefined && minutes >= ring.bell && minutes - ring.bell < 0.2) return { honey: 0, arcs: five(() => ({ lit: 1, elapsed: ALL, level: 1, loose: 0 })) };
  const lit = ring.kind === "rest" && ring.lit;
  return { honey: 0, arcs: five(() => (lit ? { lit: DONE, elapsed: ALL, level: 0.8, loose: 0.1 } : { ...QUIET, loose: 0.4 })) };
};

/** Fairy lights go up in December and come down after New Year. */
export const isFestive = (date: string) => date.slice(5) >= "12-01" || date.slice(5) <= "01-06";
