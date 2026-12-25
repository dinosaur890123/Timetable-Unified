import { describe, expect, it } from "vitest";
import { sghs } from "@/lib/schools/sghs";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { toMinutes } from "@/lib/timetable/time";
import type { Lesson } from "@/lib/timetable/types";
import { portalPicture, type PortalOptions } from "@/test/portal";
import { keyOf } from "./editor";
import { locate, look, LOOK_WIDTH, type Pixels } from "./locate";

const schedule = sghs.defaults.schedules[0];
const B = sampleTimetable().lessons.filter((l) => l.week === "B");
const keys = (lessons: Lesson[] = B) => lessons.map((l) => keyOf(l.weekday, l.slotId));

const seen = (pixels: Pixels) => {
  const work = look(pixels);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
};
const pixels = async (picture: ReturnType<typeof portalPicture>): Promise<Pixels> => {
  const { data, info } = await picture.resize({ width: LOOK_WIDTH, withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
};
/** Where src/test/portal.ts draws a class, as shares of the picture. */
const drawn = (key: string, { width = 1600, height = 845, weekend = true }: PortalOptions = {}) => {
  const slot = schedule.slots.find((s) => s.id === key.slice(1))!;
  const column = (width - 48) / (weekend ? 6.85 : 5);
  const y = (clock: string) => (72 + ((toMinutes(clock) - 460) / 515) * (height - 72)) / height;
  return { x: (48 + column * (Number(key[0]) - 1)) / width, y: y(slot.start), w: column / width, h: y(slot.end) - y(slot.start) };
};
const expectAll = (boxes: Record<string, { x: number; y: number; w: number; h: number }> | null, wanted: string[], options?: PortalOptions) => {
  expect(boxes).not.toBeNull();
  for (const key of wanted) {
    const [is, should] = [boxes![key], drawn(key, options)];
    for (const part of ["x", "y", "w", "h"] as const) expect(Math.abs(is[part] - should[part]), `${key} ${part}`).toBeLessThan(0.012);
  }
};

describe("finding classes in a screenshot", () => {
  it.each<[string, PortalOptions]>([
    ["the usual one", {}],
    ["one without the weekend", { weekend: false, width: 1280, height: 900 }],
    ["a wide, short one", { width: 1900, height: 700 }],
    ["a narrow one", { width: 1000, height: 1100, weekend: false }],
  ])("finds every class in %s", async (_, options) => {
    expectAll(locate(seen(await pixels(portalPicture(options))), keys(), schedule), keys(), options);
  });

  it("gives the same answer whichever block it happens to see first", async () => {
    // Shrunk small enough, a whole day fits inside one tall block, and that mustn't pass for a match.
    const found = seen(await pixels(portalPicture()));
    for (let turn = 1; turn < 6; turn++) {
      const columns = found.columns.map((c) => ({ ...c, rects: [...c.rects.slice(turn), ...c.rects.slice(0, turn)].reverse() }));
      expectAll(locate({ ...found, columns }, keys(), schedule), keys());
    }
  });

  it("knows where the empty slots are too", async () => {
    const missing = ["13", "42"];
    const change = (l: Lesson) => (missing.includes(keyOf(l.weekday, l.slotId)) ? null : l);
    const boxes = locate(seen(await pixels(portalPicture({ change }))), keys().filter((k) => !missing.includes(k)), schedule);
    expectAll(boxes, [...keys(), "10"]);
  });

  it("isn't fooled when a whole day has nothing in it", async () => {
    const change = (l: Lesson) => (l.weekday === 1 ? null : l);
    const left = keys().filter((k) => k[0] !== "1");
    expectAll(locate(seen(await pixels(portalPicture({ change }))), left, schedule), left);
  });

  it("still works when one class was misread into the wrong period", async () => {
    const wrong = keys().map((k) => (k === "33" ? "3R1" : k));
    expectAll(locate(seen(await pixels(portalPicture())), wrong, schedule), keys().filter((k) => k !== "33"));
  });

  it("reads a table with rows all the same height", () => {
    const [width, height] = [700, 420];
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    const rows = ["1", "2", "3", "4", "HR", "5"];
    for (let day = 0; day < 5; day++) {
      rows.forEach((_, row) => {
        for (let y = 40 + row * 60; y < 96 + row * 60; y++) for (let x = 60 + day * 125; x < 180 + day * 125; x++) data.set([90 + day * 25, 200 - row * 25, 120], (y * width + x) * 4);
      });
    }
    const boxes = locate(seen({ data, width, height }), [1, 2, 3, 4, 5].flatMap((d) => rows.map((r) => keyOf(d, r))), schedule)!;
    expect(Math.round(boxes["23"].y * height)).toBe(160);
    expect(Math.round(boxes["5HR"].x * width)).toBe(560);
  });

  it("says when it can't tell, instead of guessing", async () => {
    // A photo at an angle, a blank page, and something that isn't a timetable.
    const angle = portalPicture().rotate(9, { background: "#444" });
    expect(locate(seen(await pixels(angle)), keys(), schedule)).toBeNull();
    const blank = { data: new Uint8ClampedArray(300 * 200 * 4).fill(240), width: 300, height: 200 };
    expect(locate(seen(blank), keys(), schedule)).toBeNull();
    expect(locate(seen(await pixels(portalPicture())), ["11", "12"], schedule)).toBeNull();
  });
});
