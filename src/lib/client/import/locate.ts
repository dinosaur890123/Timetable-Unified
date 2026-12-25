import { toMinutes } from "@/lib/timetable/time";
import type { BellSchedule } from "@/lib/timetable/types";
import { keyOf, placeOf, type Key } from "./editor";

/**
 * Finds each class in the student's own screenshot, so a doubtful one can be shown beside what was read. The reader says what's in the
 * picture but not where, and it doesn't need to: a portal draws the week as coloured blocks of one width, in columns, at heights that
 * follow the clock. So this finds the blocks, works out which column is which day and how far down each minute is, and checks that
 * nearly every class lands on a block. When that doesn't add up (a photo, a plain table) it says so, and the whole picture is shown
 * instead. A wrong close-up would be worse than none.
 */

export type Box = { x: number; y: number; w: number; h: number }; // as shares of the picture
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };
type Rect = { x: number; y: number; w: number; h: number };
type Column = { weekday: number; rects: Rect[]; left: number; width: number };
type Span = [top: number, bottom: number];

/** How wide the picture should be before looking. Wide enough for the hairline between two blocks of one colour to survive. */
export const LOOK_WIDTH = 760;

const SAME = 42; // how far apart two colours can be, over red, green and blue, and still be one block

/** Areas of one flat colour, about the size of a class. It stops for breath now and then, so a slow phone can keep drawing. */
export function* findBlocks({ data, width, height }: Pixels): Generator<void, Rect[]> {
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const found: Rect[] = [];
  let work = 0;
  for (let start = 0; start < seen.length; start++) {
    if (seen[start]) continue;
    const [r, g, b] = [data[start * 4], data[start * 4 + 1], data[start * 4 + 2]];
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    let [x0, y0, x1, y1, area] = [width, height, 0, 0, 0];
    while (top) {
      const at = stack[--top];
      const x = at % width;
      const y = (at - x) / width;
      area++;
      if (++work % 12_000 === 0) yield;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let side = 0; side < 4; side++) {
        const next = side === 0 ? at - 1 : side === 1 ? at + 1 : side === 2 ? at - width : at + width;
        if ((side === 0 && x === 0) || (side === 1 && x === width - 1) || next < 0 || next >= seen.length || seen[next]) continue;
        const i = next * 4;
        if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) > SAME) continue;
        seen[next] = 1;
        stack[top++] = next;
      }
    }
    const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
    if (w >= width * 0.045 && w <= width * 0.3 && h >= 5 && h <= height * 0.45 && area >= w * h * 0.42) found.push({ x: x0, y: y0, w, h });
  }
  return found;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const middle = (r: Rect) => r.y + r.h / 2;

/** Blocks of the usual width, gathered into evenly spaced columns, numbered from the left. */
const findColumns = (rects: Rect[]): { index: number; rects: Rect[]; left: number; width: number }[] => {
  // The width most of the coloured area has. Tags inside a block are narrower and don't count for much.
  const support = (w: number) => rects.reduce((sum, r) => sum + (Math.abs(r.w - w) <= w * 0.08 ? r.w * r.h : 0), 0);
  const usual = rects.reduce((best, r) => (support(r.w) > support(best) ? r.w : best), 0);
  const classes = rects.filter((r) => Math.abs(r.w - usual) <= usual * 0.08).sort((a, b) => a.x - b.x);
  const groups: Rect[][] = [];
  for (const r of classes) {
    const last = groups.at(-1);
    if (last && r.x - median(last.map((l) => l.x)) <= usual * 0.12) last.push(r);
    else groups.push([r]);
  }
  if (groups.length < 2) return [];
  const lefts = groups.map((g) => median(g.map((r) => r.x)));
  const gaps = lefts.slice(1).map((x, i) => x - lefts[i]);
  const pitch = median(gaps.map((gap) => gap / Math.max(1, Math.round(gap / usual))));
  if (pitch < usual * 0.94 || pitch > usual * 1.5) return [];
  const columns = groups.map((g, i) => ({ index: Math.round((lefts[i] - lefts[0]) / pitch), rects: g, left: lefts[i], width: median(g.map((r) => r.w)) }));
  const even = columns.every((c) => Math.abs(lefts[0] + c.index * pitch - c.left) <= pitch * 0.12);
  return even && new Set(columns.map((c) => c.index)).size === columns.length ? columns : [];
};

type Lesson = { key: Key; weekday: number; slotId: string };
type Placing = { /** The block each class landed on. */ blocks: Map<Key, Rect>; matched: number; score: number; spans: Map<string, Span> };

/** How well a guess at where each period starts and ends fits the blocks that are there. */
const tryPlacing = (columns: Column[], lessons: Lesson[], spans: Map<string, Span>): Placing => {
  const blocks = new Map<Key, Rect>();
  const used = new Set<Rect>();
  let joined = 0;
  for (const lesson of lessons) {
    const rects = columns.find((c) => c.weekday === lesson.weekday)?.rects;
    const span = spans.get(lesson.slotId);
    if (!rects || !span) continue;
    const [top, bottom] = span;
    const tolerance = Math.max(3, (bottom - top) * 0.09);
    const exact = rects.find((r) => Math.abs(r.y - top) <= tolerance && Math.abs(r.y + r.h - bottom) <= tolerance);
    if (exact) {
      blocks.set(lesson.key, exact);
      used.add(exact);
      continue;
    }
    // Two in a row in one colour can look like a single tall block. No taller than that, though, or everything would fit in anything.
    const tall = rects.find((r) => r.y <= top + tolerance && r.y + r.h >= bottom - tolerance && r.h <= (bottom - top) * 2.5);
    if (!tall) continue;
    used.add(tall);
    joined++;
  }
  // A class on a block of its own is good evidence, one that shares is some, and a block with no class to explain it counts against.
  const strays = columns.reduce((n, c) => n + c.rects.filter((r) => !used.has(r)).length, 0);
  return { blocks, matched: blocks.size + joined, score: blocks.size + joined * 0.5 - strays * 0.5, spans };
};

/** Drawn to the clock: a period twice as long is twice as tall. */
const byTheClock = (columns: Column[], lessons: Lesson[], schedule: BellSchedule): Placing | null => {
  const slots = schedule.slots.map((s) => ({ id: s.id, start: toMinutes(s.start), end: toMinutes(s.end) }));
  let best: Placing | null = null;
  const consider = (offset: number, scale: number) => {
    const placing = tryPlacing(columns, lessons, new Map(slots.map((s) => [s.id, [offset + s.start * scale, offset + s.end * scale]])));
    if (!best || placing.score > best.score) best = placing;
    return placing;
  };
  for (const column of columns) {
    const own = lessons.filter((l) => l.weekday === column.weekday);
    for (const lesson of own) {
      const slot = slots.find((s) => s.id === lesson.slotId)!;
      if (slot.end - slot.start < 30) continue; // too short to measure by
      for (const r of column.rects) {
        const scale = r.h / (slot.end - slot.start);
        consider(r.y - slot.start * scale, scale);
      }
    }
  }
  const first = best as Placing | null;
  if (!first) return null;
  // Now that it's known which block is which, measure across all of them instead of just the one.
  const points = lessons.flatMap((l) => {
    const block = first.blocks.get(l.key);
    const slot = slots.find((s) => s.id === l.slotId)!;
    return block ? [[slot.start, block.y], [slot.end, block.y + block.h]] : [];
  });
  if (points.length > 4) {
    const mean = (i: 0 | 1) => points.reduce((sum, p) => sum + p[i], 0) / points.length;
    const [mx, my] = [mean(0), mean(1)];
    const scale = points.reduce((sum, [x, y]) => sum + (x - mx) * (y - my), 0) / points.reduce((sum, [x]) => sum + (x - mx) ** 2, 0);
    consider(my - mx * scale, scale);
  }
  return best;
};

/** Drawn as rows: every period the same height, or whatever height it likes, but level from day to day. */
const byRows = (columns: Column[], lessons: Lesson[], schedule: BellSchedule): Placing | null => {
  const rows: Rect[][] = [];
  for (const r of columns.flatMap((c) => c.rects).sort((a, b) => middle(a) - middle(b))) {
    const last = rows.at(-1);
    if (last && middle(r) - median(last.map(middle)) <= r.h * 0.35) last.push(r);
    else rows.push([r]);
  }
  const used = schedule.slots.filter((s) => lessons.some((l) => l.slotId === s.id));
  if (rows.length !== used.length) return null;
  return tryPlacing(columns, lessons, new Map(used.map((s, i) => [s.id, [median(rows[i].map((r) => r.y)), median(rows[i].map((r) => r.y + r.h))]])));
};

/** What was found in a picture, before anyone knows what it says. */
export type Look = { columns: ReturnType<typeof findColumns>; width: number; height: number };

export function* look(pixels: Pixels): Generator<void, Look> {
  return { columns: findColumns(yield* findBlocks(pixels)), width: pixels.width, height: pixels.height };
}

/** Where every slot is in the picture, the empty ones too. Null when it can't be sure. */
export const locate = ({ columns: found, width, height }: Look, keys: Key[], schedule: BellSchedule): Record<Key, Box> | null => {
  const lessons = keys.map((key): Lesson => ({ key, ...placeOf(key) })).filter((l) => schedule.slots.some((s) => s.id === l.slotId));
  if (lessons.length < 6 || found.length < 2) return null;
  const days = [...new Set(lessons.map((l) => l.weekday))];

  // Which day the first column is. The days that have classes should be the columns that have blocks.
  const shifts = [1, 2, 3, 4, 5].map((first) => {
    const columns = found.map((c) => c.index + first);
    return { first, score: days.filter((d) => columns.includes(d)).length - columns.filter((c) => !days.includes(c)).length };
  });
  const { first } = shifts.reduce((a, b) => (b.score > a.score ? b : a));
  const columns = found.map((c): Column => ({ ...c, weekday: c.index + first })).filter((c) => c.weekday <= 5);

  const placings = [byTheClock(columns, lessons, schedule), byRows(columns, lessons, schedule)].filter((p): p is Placing => p !== null);
  if (!placings.length) return null;
  const best = placings.reduce((a, b) => (b.score > a.score ? b : a));
  if (best.matched < 6 || best.matched < lessons.length * 0.75 || best.score < lessons.length * 0.6) return null;

  const boxes: Record<Key, Box> = {};
  for (const column of columns) {
    for (const [slotId, span] of best.spans) {
      const key = keyOf(column.weekday, slotId);
      const block = best.blocks.get(key);
      const [top, bottom] = block ? [block.y, block.y + block.h] : span;
      if (top >= 0 && bottom <= height) boxes[key] = { x: column.left / width, y: top / height, w: column.width / width, h: (bottom - top) / height };
    }
  }
  return boxes;
};
