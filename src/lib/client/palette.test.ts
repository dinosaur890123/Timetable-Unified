import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HUES } from "@/server/import/colours";
import { freeColour, nearestColour, SUBJECT_PALETTE } from "./palette";

type Rgb = [number, number, number];
/** OKLCH to linear sRGB. */
const fromOklch = (text: string): Rgb => {
  const [L, C, h] = text.match(/[\d.]+/g)!.map(Number);
  const [a, b] = [C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)];
  const [l, m, s] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};
const fromHex = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Rgb;
const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const css = readFileSync("src/app/globals.css", "utf8");
const subjects = readFileSync("src/app/subjects.css", "utf8");
const block = (theme: "light" | "dark") => css.slice(css.indexOf(theme === "light" ? ":root," : '[data-theme="dark"] {'), css.indexOf("}", css.indexOf(theme === "light" ? ":root," : '[data-theme="dark"] {')));
const token = (theme: "light" | "dark", name: string) => fromHex(new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(block(theme))![1]);

describe.each(["light", "dark"] as const)("%s theme", (theme) => {
  const ground = token(theme, "ground");
  const surfaces = [ground, token(theme, "raised"), token(theme, "sunken")];
  it("has readable text on every surface", () => {
    for (const surface of surfaces) {
      expect(contrast(token(theme, "fg"), surface)).toBeGreaterThan(12);
      for (const name of ["fg-2", "fg-3", "danger", "warn", "ok"]) expect(contrast(token(theme, name), surface), name).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("has edges you can see around inputs and switches", () => {
    for (const name of ["ground", "raised"]) expect(contrast(token(theme, "edge"), token(theme, name)), name).toBeGreaterThanOrEqual(3);
  });
  it("has accents that can be seen and accent text that can be read", () => {
    const rules = [...css.matchAll(/\[data-accent="(\w+)"\] \{ --accent: var\(--if-light, (#\w+)\) var\(--if-dark, (#\w+)\); --accent-ink: var\(--if-light, (#\w+)\) var\(--if-dark, (#\w+)\); \}/g)];
    expect(rules).toHaveLength(6);
    for (const [, name, light, dark, lightInk, darkInk] of rules) {
      const [accent, ink] = theme === "light" ? [light, lightInk] : [dark, darkInk];
      expect(contrast(fromHex(accent), ground), name).toBeGreaterThanOrEqual(3);
      for (const surface of surfaces) expect(contrast(fromHex(ink), surface), `${name} text`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("has twelve subject colours that work together and match the stylesheet", () => {
    expect(SUBJECT_PALETTE).toHaveLength(12);
    SUBJECT_PALETTE.forEach((colour, i) => {
      const { fill, ink, solid } = colour[theme];
      expect(contrast(fromOklch(ink), fromOklch(fill)), `${colour.name} on its fill`).toBeGreaterThanOrEqual(7);
      expect(contrast(fromOklch(ink), ground), `${colour.name} on the page`).toBeGreaterThanOrEqual(7);
      expect(contrast(fromOklch(solid), ground), `${colour.name} dot`).toBeGreaterThanOrEqual(3);
      for (const value of [fill, ink, solid]) for (const c of fromOklch(value)) expect(c).toBeGreaterThan(-0.002);
      const rule = subjects.slice(subjects.indexOf(`[data-subject="${i}"] {`), subjects.indexOf("}", subjects.indexOf(`[data-subject="${i}"] {`)));
      for (const name of ["fill", "ink", "solid"] as const) expect(rule).toContain(`--${name}: var(--if-light, ${colour.light[name]}) var(--if-dark, ${colour.dark[name]})`);
    });
  });
});

it("has the same hues as the screenshot reader", () => {
  expect(HUES).toEqual(SUBJECT_PALETTE.map((c) => (c.name === "Stone" ? null : c.hue)));
});

describe("choosing a colour", () => {
  it("matches by hue, and greys to stone", () => {
    expect(SUBJECT_PALETTE[nearestColour(29)].name).toBe("Red");
    expect(SUBJECT_PALETTE[nearestColour(110)].name).toBe("Olive");
    expect(SUBJECT_PALETTE[nearestColour(359)].name).toBe("Pink");
    expect(SUBJECT_PALETTE[nearestColour(5)].name).toBe("Pink");
    expect(SUBJECT_PALETTE[nearestColour(145)].name).toBe("Green");
    expect(SUBJECT_PALETTE[nearestColour(264)].name).toBe("Periwinkle");
    expect(SUBJECT_PALETTE[nearestColour(200, 0.01)].name).toBe("Stone");
  });
  it("gives a new subject one that isn't taken", () => {
    expect(freeColour([0, 1, 2])).toBe(3);
    expect(freeColour([...Array(12).keys(), 0])).toBe(1);
  });
});
