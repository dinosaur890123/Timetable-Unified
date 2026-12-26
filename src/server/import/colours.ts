import type { CellColour } from "./reading";

/**
 * Gives each subject a colour from the app's palette that feels like the one it had in the screenshot. The list matches
 * SUBJECT_PALETTE in src/lib/client/palette.ts: red, yellow, amber, olive, green, teal, cyan, stone, periwinkle, violet,
 * plum, pink.
 */
export const HUES = [26, 95, 60, 120, 150, 181, 220, null, 268, 297, 327, 358];
const STONE = 7;

const CLOSEST: Record<CellColour, number | null> = {
  red: 0,
  orange: 2,
  brown: 2,
  yellow: 1,
  khaki: 3,
  lime: 3,
  green: 4,
  teal: 5,
  cyan: 6,
  blue: 8,
  lavender: 8,
  purple: 9,
  magenta: 11,
  pink: 11,
  white: null,
  grey: null,
  black: null,
};

const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

type Wanted = { id: string; colour: CellColour; /** The palette index this school's students always see it in. */ usual?: number };

/**
 * Nobody shares while there are colours to spare. Subjects earlier in the list choose first, then those that had no
 * colour of their own (white or grey) take stone, or whatever is furthest from what's already used. `kept` are subjects
 * the student has already coloured.
 */
export const assignColours = (subjects: Wanted[], kept: ReadonlyMap<string, number> = new Map()): Map<string, number> => {
  const chosen = new Map<string, number>();
  for (const { id } of subjects) if (kept.has(id)) chosen.set(id, kept.get(id)!);
  const uses = HUES.map(() => 0);
  for (const colour of kept.values()) uses[colour]++;

  const pick = (score: (index: number) => number) => {
    const least = Math.min(...uses);
    let best = -1;
    for (let i = 0; i < HUES.length; i++) if (uses[i] === least && (best < 0 || score(i) < score(best))) best = i;
    uses[best]++;
    return best;
  };
  const waiting = subjects.filter(({ id }) => !chosen.has(id));
  for (const { id, colour, usual } of waiting) {
    const wanted = usual ?? CLOSEST[colour];
    if (wanted === null) continue;
    if (wanted === STONE) {
      chosen.set(id, pick((i) => (i === STONE ? -1 : i)));
      continue;
    }
    const hue = HUES[wanted]!;
    chosen.set(id, pick((i) => (i === STONE ? 1000 : apart(HUES[i]!, hue))));
  }
  for (const { id } of waiting) {
    if (chosen.has(id)) continue;
    const used = HUES.filter((hue, i): hue is number => hue !== null && uses[i] > 0);
    chosen.set(id, pick((i) => (i === STONE ? -1000 : -Math.min(360, ...used.map((hue) => apart(HUES[i]!, hue))))));
  }
  return chosen;
};
