import { useId } from "react";
import type { RingLook } from "./day-arcs";

/**
 * The ring without WebGL: the same grains, drawn once as SVG. It's what's there before the live one loads, and it's all there is
 * with reduced motion, on a device that can't keep up, or with the ring turned off in Settings.
 */

type Mode = "tight" | "loose" | "honey";

const R = 100 / 1.144;
const r = R * 0.144;
const HALF = (21 * Math.PI) / 180 * R + r;
const GRAINS = 430;

/** The same grains every time, on the server and in the browser. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const CELL = R * 0.066;
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** Moves a point to the nearest wall of a honeycomb. */
const toWall = (x: number, y: number, keep: number): [number, number] => {
  const [sx, sy] = [2 * CELL, 2 * CELL * Math.sqrt(3)];
  const one = [mod(x, sx) - sx / 2, mod(y, sy) - sy / 2];
  const two = [mod(x - sx / 2, sx) - sx / 2, mod(y - sy / 2, sy) - sy / 2];
  const g = Math.hypot(one[0], one[1]) < Math.hypot(two[0], two[1]) ? one : two;
  const d = Math.max(Math.abs(g[0]), Math.abs(g[0] * 0.5 + g[1] * 0.866), Math.abs(g[0] * 0.5 - g[1] * 0.866), 0.05);
  const by = (CELL / d) * keep - 1;
  return [x + g[0] * by, y + g[1] * by];
};

const cache = new Map<string, string[]>();
/** One arc as three paths, faint to bright. Each dot is a line with no length and round ends, which is the cheapest dot there is. */
const arcDots = (i: number, mode: Mode): string[] => {
  const key = `${i}${mode}`;
  const made = cache.get(key);
  if (made) return made;
  const random = seeded(7 + i * 101);
  const paths = ["", "", ""];
  for (let n = 0; n < GRAINS; n++) {
    const s = (random() * 2 - 1) * HALF;
    const over = Math.max(Math.abs(s) - (HALF - r), 0) / r;
    const v = random() * Math.PI * 2;
    const skin = random() < 0.74 ? 0.86 + random() * 0.14 : Math.sqrt(random()) * 0.86;
    const [drift, turn, jitter] = [random(), random() * Math.PI * 2, random()];
    const across = r * Math.sqrt(Math.max(0, 1 - over * over)) * Math.cos(v) * skin;
    const angle = ((36 + 72 * i) * Math.PI) / 180 + s / R;
    let x = Math.sin(angle) * (R - across);
    let y = -Math.cos(angle) * (R - across);
    if (mode === "loose") {
      const by = r * (0.12 + 1.5 * drift ** 4);
      x += Math.cos(turn) * by;
      y += Math.sin(turn) * by;
    }
    if (mode === "honey" && drift > 0.1) [x, y] = toWall(x, y, 0.95 + jitter * 0.1);
    // Light comes from above and to the left, as it does in the live one.
    const facing = Math.max(0, -Math.cos(v) * (0.62 * Math.cos(angle) - 0.42 * Math.sin(angle)) + 0.66 * Math.abs(Math.sin(v)));
    const bright = mode === "honey" ? 0.6 + jitter * 0.3 : 0.2 + facing;
    paths[bright > 0.78 ? 2 : bright > 0.48 ? 1 : 0] += `M${(100 + x).toFixed(1)} ${(100 + y).toFixed(1)}h0`;
  }
  cache.set(key, paths);
  return paths;
};

const wedge = (i: number, elapsed: number) => {
  const [from, to] = [36 + 72 * i - 29.6, 36 + 72 * i - 29.6 + 59.2 * Math.min(1, elapsed)].map((d) => (d * Math.PI) / 180);
  const at = (a: number) => `${(100 + Math.sin(a) * 130).toFixed(1)} ${(100 - Math.cos(a) * 130).toFixed(1)}`;
  return `M100 100L${at(from)}A130 130 0 0 1 ${at(to)}Z`;
};

const LEVELS = [{ width: 0.75, opacity: 0.4 }, { width: 0.9, opacity: 0.7 }, { width: 1.05, opacity: 1 }];

export const StillRing = ({ look }: { look: RingLook }) => {
  const id = useId();
  return (
    <svg viewBox="0 0 200 200" className="dial__still" aria-hidden="true" fill="none" strokeLinecap="round">
      {look.arcs.map((arc, i) => {
        const mode: Mode = look.honey > 0.5 ? "honey" : arc.loose > 0.25 ? "loose" : "tight";
        const dots = arcDots(i, mode).map((d, n) => <path key={n} d={d} strokeWidth={LEVELS[n].width} opacity={LEVELS[n].opacity} />);
        const part = arc.lit > 0.02 && arc.elapsed < 1;
        return (
          <g key={i}>
            {(arc.lit < 0.02 || part) && <g className={mode === "honey" ? "dial__honey" : "dial__grain"} opacity={arc.level * 0.62}>{dots}</g>}
            {arc.lit > 0.02 && arc.elapsed > 0 && (
              <>
                {part && <clipPath id={`${id}${i}`}><path d={wedge(i, arc.elapsed)} /></clipPath>}
                <g className={mode === "honey" ? "dial__honey" : "dial__lit"} opacity={arc.lit < 1 ? 0.35 + arc.lit * 0.4 : 1} clipPath={part ? `url(#${id}${i})` : undefined}>{dots}</g>
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
};
