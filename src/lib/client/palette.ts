/**
 * The twelve subject colours. `Subject.colour` is an index into this list, so a theme can redraw them and a colour read
 * off a screenshot can be matched by hue (`nearestColour`). They're drawn in CSS from src/app/subjects.css; the test next
 * door checks that the two agree and that every pairing is readable.
 *
 * `fill` is a block's background, `ink` is the text on it (and fine on the page too), `solid` is for dots and small marks.
 */
export type SubjectTone = { fill: string; ink: string; solid: string };
export type SubjectColour = { name: string; hue: number; light: SubjectTone; dark: SubjectTone };

export const SUBJECT_PALETTE: SubjectColour[] = [
  { name: "Red", hue: 26, light: { fill: "oklch(0.888 0.047 26)", ink: "oklch(0.38 0.08 26)", solid: "oklch(0.61 0.131 26)" }, dark: { fill: "oklch(0.318 0.052 26)", ink: "oklch(0.87 0.066 26)", solid: "oklch(0.745 0.124 26)" } },
  { name: "Yellow", hue: 95, light: { fill: "oklch(0.908 0.054 95)", ink: "oklch(0.38 0.079 95)", solid: "oklch(0.59 0.121 95)" }, dark: { fill: "oklch(0.353 0.06 95)", ink: "oklch(0.87 0.066 95)", solid: "oklch(0.795 0.136 95)" } },
  { name: "Amber", hue: 60, light: { fill: "oklch(0.893 0.052 60)", ink: "oklch(0.38 0.08 60)", solid: "oklch(0.61 0.138 60)" }, dark: { fill: "oklch(0.328 0.057 60)", ink: "oklch(0.87 0.066 60)", solid: "oklch(0.755 0.13 60)" } },
  { name: "Olive", hue: 120, light: { fill: "oklch(0.888 0.047 120)", ink: "oklch(0.38 0.08 120)", solid: "oklch(0.605 0.125 120)" }, dark: { fill: "oklch(0.323 0.052 120)", ink: "oklch(0.87 0.066 120)", solid: "oklch(0.755 0.118 120)" } },
  { name: "Green", hue: 150, light: { fill: "oklch(0.888 0.045 150)", ink: "oklch(0.38 0.08 150)", solid: "oklch(0.6 0.119 150)" }, dark: { fill: "oklch(0.318 0.049 150)", ink: "oklch(0.87 0.066 150)", solid: "oklch(0.745 0.112 150)" } },
  { name: "Teal", hue: 181, light: { fill: "oklch(0.888 0.04 181)", ink: "oklch(0.38 0.064 181)", solid: "oklch(0.6 0.106 181)" }, dark: { fill: "oklch(0.318 0.044 181)", ink: "oklch(0.87 0.053 181)", solid: "oklch(0.745 0.1 181)" } },
  { name: "Cyan", hue: 220, light: { fill: "oklch(0.888 0.042 220)", ink: "oklch(0.38 0.068 220)", solid: "oklch(0.605 0.11 220)" }, dark: { fill: "oklch(0.318 0.047 220)", ink: "oklch(0.87 0.056 220)", solid: "oklch(0.745 0.112 220)" } },
  { name: "Stone", hue: 75, light: { fill: "oklch(0.888 0.011 75)", ink: "oklch(0.38 0.02 75)", solid: "oklch(0.61 0.031 75)" }, dark: { fill: "oklch(0.318 0.012 75)", ink: "oklch(0.87 0.017 75)", solid: "oklch(0.745 0.029 75)" } },
  { name: "Periwinkle", hue: 268, light: { fill: "oklch(0.888 0.049 268)", ink: "oklch(0.38 0.08 268)", solid: "oklch(0.61 0.131 268)" }, dark: { fill: "oklch(0.318 0.055 268)", ink: "oklch(0.87 0.063 268)", solid: "oklch(0.745 0.124 268)" } },
  { name: "Violet", hue: 297, light: { fill: "oklch(0.888 0.047 297)", ink: "oklch(0.38 0.08 297)", solid: "oklch(0.61 0.125 297)" }, dark: { fill: "oklch(0.318 0.052 297)", ink: "oklch(0.87 0.066 297)", solid: "oklch(0.745 0.118 297)" } },
  { name: "Plum", hue: 327, light: { fill: "oklch(0.888 0.047 327)", ink: "oklch(0.38 0.08 327)", solid: "oklch(0.61 0.125 327)" }, dark: { fill: "oklch(0.318 0.052 327)", ink: "oklch(0.87 0.066 327)", solid: "oklch(0.745 0.118 327)" } },
  { name: "Pink", hue: 358, light: { fill: "oklch(0.888 0.047 358)", ink: "oklch(0.38 0.08 358)", solid: "oklch(0.61 0.131 358)" }, dark: { fill: "oklch(0.318 0.052 358)", ink: "oklch(0.87 0.066 358)", solid: "oklch(0.745 0.124 358)" } },
];

/** Stone has no hue worth matching. It's for greys. */
const STONE = 7;

/** The palette index closest to a colour, given as OKLCH hue in degrees and chroma. */
export const nearestColour = (hue: number, chroma = 0.1): number => {
  if (chroma < 0.035) return STONE;
  const distance = (a: number) => Math.min(Math.abs(a - hue), 360 - Math.abs(a - hue));
  return SUBJECT_PALETTE.reduce((best, colour, i) => (i !== STONE && distance(colour.hue) < distance(SUBJECT_PALETTE[best].hue) ? i : best), 0);
};

/** The first colour nobody is using, for a subject added by hand. */
export const freeColour = (used: number[]): number => {
  const counts = SUBJECT_PALETTE.map((_, i) => used.filter((c) => c === i).length);
  return counts.indexOf(Math.min(...counts));
};
