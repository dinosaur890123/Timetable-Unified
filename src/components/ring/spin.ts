/**
 * Hold the logo and the ring winds back. Let go and it whips round, always a whole number of turns, so every arc comes home. The
 * logo and the ring both read their angle from here, from nothing but the time, so they always agree.
 */
const TURN = Math.PI * 2;
const WIND = 0.95;
const EASE = 3.4;

type Spin = { angle: number; speed: number; active: boolean };
const STILL: Spin = { angle: 0, speed: 0, active: false };

const watchers = new Set<(what: "hold" | "release") => void>();
let from = 0;
let heldAt: number | null = null;
let freed: { at: number; start: number; end: number; length: number } | null = null;

const tell = (what: "hold" | "release") => watchers.forEach((watch) => watch(what));
const pull = (now: number, since: number) => 1 - Math.exp(-(now - since) / 900);

export const spinAt = (now = performance.now()): Spin => {
  if (heldAt !== null) return { angle: from - WIND * pull(now, heldAt), speed: 0, active: true };
  if (!freed) return STILL;
  const x = (now - freed.at) / freed.length;
  if (x >= 1) {
    freed = null;
    return STILL;
  }
  const distance = freed.end - freed.start;
  return {
    angle: freed.start + distance * (1 - (1 - x) ** EASE),
    speed: (distance * EASE * (1 - x) ** (EASE - 1)) / (freed.length / 1000),
    active: true,
  };
};

export const holdRing = () => {
  const { angle } = spinAt();
  from = angle - TURN * Math.round(angle / TURN);
  heldAt = performance.now();
  freed = null;
  tell("hold");
};

export const releaseRing = () => {
  if (heldAt === null) return;
  const now = performance.now();
  const power = pull(now, heldAt);
  const { angle } = spinAt(now);
  heldAt = null;
  freed = { at: now, start: angle, end: TURN * (1 + Math.round(power * 6)), length: 1300 + power * 2700 };
  tell("release");
};

export const watchSpin = (watch: (what: "hold" | "release") => void) => {
  watchers.add(watch);
  return () => void watchers.delete(watch);
};
