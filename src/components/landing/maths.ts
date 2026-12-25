export const FIVE = [0, 1, 2, 3, 4] as const;

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const ease = (t: number) => t * t * (3 - 2 * t);
/** Starts and stops with no jolt at all, for anything the eye follows. */
export const glide = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const approach = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
