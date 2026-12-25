import { scheduleSpan } from "@/lib/timetable/changes";
import { toMinutes } from "@/lib/timetable/time";
import type { BellSchedule, BellSlot } from "@/lib/timetable/types";
import { plural } from "../format";

/** Editing one day's bells: what's wrong with them, what looks odd, and the few changes that move more than one bell. */

export const clockOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const LAST_MINUTE = 23 * 60 + 59;

export type SlotProblem = {
  /** Which row it's about. */
  slot: number;
  field: "id" | "label" | "start" | "end";
  message: string;
  /** Moving this row and everything after it by this many minutes would sort it out. */
  push?: number;
  /** They only need putting in order. */
  sort?: boolean;
};

const filled = (slot: BellSlot) => /^\d\d:\d\d$/.test(slot.start) && /^\d\d:\d\d$/.test(slot.end);
const nameOf = (slot: BellSlot, i: number) => slot.label.trim() || `Row ${i + 1}`;

export const sortSlots = (slots: BellSlot[]) => [...slots].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
const fits = (slots: BellSlot[]) => slots.every((s, i) => filled(s) && s.end > s.start && (i === 0 || s.start >= slots[i - 1].end));

/** What has to be fixed before these bells can be saved. The server checks the same things. */
export const slotProblems = (slots: BellSlot[]): SlotProblem[] => {
  const problems: SlotProblem[] = [];
  const sortable = !fits(slots) && fits(sortSlots(slots));
  slots.forEach((slot, i) => {
    const name = nameOf(slot, i);
    if (!slot.label.trim()) problems.push({ slot: i, field: "label", message: `Row ${i + 1} needs a name.` });
    if (!slot.id.trim()) problems.push({ slot: i, field: "id", message: `${name} needs a code.` });
    else {
      const first = slots.findIndex((s) => s.id === slot.id);
      if (first < i) problems.push({ slot: i, field: "id", message: `${name} and ${nameOf(slots[first], first)} have the same code, ${slot.id}. Each needs its own.` });
    }
    if (!filled(slot)) {
      problems.push({ slot: i, field: slot.start ? "end" : "start", message: `${name} needs ${slot.start ? "an end time" : slot.end ? "a start time" : "times"}.` });
      return;
    }
    if (slot.end <= slot.start) {
      problems.push({ slot: i, field: "end", message: `${name} ends ${slot.end === slot.start ? "when" : "before"} it starts.` });
      return;
    }
    const before = slots[i - 1];
    if (!before || !filled(before) || before.end <= before.start || slot.start >= before.end) return;
    const late = toMinutes(before.end) - toMinutes(slot.start);
    const room = LAST_MINUTE - Math.max(...slots.slice(i).filter(filled).map((s) => toMinutes(s.end)));
    problems.push({
      slot: i,
      field: "start",
      message: slot.end <= before.start ? `${name} is before ${nameOf(before, i - 1)}, but listed after it.` : `${name} starts before ${nameOf(before, i - 1)} ends.`,
      ...(sortable ? { sort: true } : late <= room ? { push: late } : {}),
    });
  });
  return problems;
};

/** Things that are allowed but are usually a slip, like 2:20 in the morning. */
export const slotDoubts = (slots: BellSlot[]): { slot: number; message: string }[] => {
  const doubts: { slot: number; message: string }[] = [];
  slots.forEach((slot, i) => {
    if (!filled(slot) || slot.end <= slot.start) return;
    const name = nameOf(slot, i);
    const [start, end] = [toMinutes(slot.start), toMinutes(slot.end)];
    const before = slots[i - 1];
    const gap = before && filled(before) ? start - toMinutes(before.end) : 0;
    if (start < 6 * 60 + 30) doubts.push({ slot: i, message: `${name} starts very early. Is it meant to be the afternoon?` });
    else if (end > 19 * 60) doubts.push({ slot: i, message: `${name} ends very late. Is it meant to be the morning?` });
    else if (slot.kind === "class" && end - start < 20) doubts.push({ slot: i, message: `${name} is only ${plural(end - start, "minute")} long.` });
    else if (end - start > 130) doubts.push({ slot: i, message: `${name} is ${plural(Math.round((end - start) / 6) / 10, "hour")} long.` });
    else if (gap > 20) doubts.push({ slot: i, message: `There’s nothing in the ${gap} minutes before ${name}.` });
  });
  return doubts;
};

const moved = (slot: BellSlot, by: number): BellSlot => ({ ...slot, start: clockOf(toMinutes(slot.start) + by), end: clockOf(toMinutes(slot.end) + by) });
/** Moves a row and everything after it. */
export const pushFrom = (slots: BellSlot[], from: number, by: number) => slots.map((s, i) => (i >= from && filled(s) ? moved(s, by) : s));

/** Swaps a row with the one after it. Both keep their length, and the day keeps its shape around them. */
export const swapWithNext = (slots: BellSlot[], i: number): BellSlot[] => {
  const [a, b] = [slots[i], slots[i + 1]];
  if (!a || !b) return slots;
  const next = [...slots];
  if (!filled(a) || !filled(b) || b.start < a.end) {
    [next[i], next[i + 1]] = [b, a];
    return next;
  }
  const length = toMinutes(b.end) - toMinutes(b.start);
  const from = toMinutes(a.start);
  const gap = toMinutes(b.start) - toMinutes(a.end);
  next[i] = { ...b, start: a.start, end: clockOf(from + length) };
  next[i + 1] = { ...a, start: clockOf(from + length + gap), end: b.end };
  return next;
};

const freeCode = (slots: BellSlot[], wanted: string[]) => {
  const taken = new Set(slots.map((s) => s.id));
  const found = wanted.find((id) => !taken.has(id));
  if (found) return found;
  for (let n = 1; ; n++) if (!taken.has(`X${n}`)) return `X${n}`;
};

/** A new row after this one, in the gap if there is one. */
export const addAfter = (slots: BellSlot[], i: number): BellSlot[] => {
  const before = slots[i];
  const after = slots[i + 1];
  const start = before && filled(before) ? toMinutes(before.end) : 8 * 60 + 55;
  const room = after && filled(after) ? toMinutes(after.start) - start : LAST_MINUTE - start;
  // After the last class comes another period. In the middle of the day it's more likely to be something else.
  const numbers = slots.flatMap((s) => (s.kind === "class" && /^\d+$/.test(s.id) ? [Number(s.id)] : []));
  const number = numbers.length ? Math.max(...numbers) + 1 : 1;
  const fresh: BellSlot = after
    ? { id: freeCode(slots, ["X"]), label: "", kind: "class", start: clockOf(start), end: clockOf(Math.min(LAST_MINUTE, start + (room > 0 ? Math.min(room, 60) : 15))) }
    : { id: freeCode(slots, [String(number)]), label: `Period ${number}`, kind: "class", start: clockOf(Math.min(start + (before?.kind === "class" ? 5 : 0), LAST_MINUTE - 1)), end: clockOf(Math.min(start + (before?.kind === "class" ? 65 : 60), LAST_MINUTE)) };
  return [...slots.slice(0, i + 1), fresh, ...slots.slice(i + 1)];
};

export type Early = "cut" | "squeeze";

/**
 * The day finishing at a certain time. `cut` runs the usual bells and stops. `squeeze` keeps every period and makes them all shorter,
 * to the nearest five minutes, leaving breaks as they are. Null when that leaves periods nobody would call a period.
 */
export const finishEarly = (slots: BellSlot[], at: string, how: Early): BellSlot[] | null => {
  const end = toMinutes(at);
  if (how === "cut") {
    const kept = slots.filter((s) => toMinutes(s.start) < end).map((s) => (toMinutes(s.end) > end ? { ...s, end: at } : s));
    const left = kept.filter((s) => toMinutes(s.end) - toMinutes(s.start) >= 5);
    return left.some((s) => s.kind === "class") ? left : null;
  }
  const day = slots.filter((s) => !s.optional);
  if (!day.length) return null;
  const early = slots.filter((s) => s.optional && s.end <= day[0].start);
  const classes = day.filter((s) => s.kind === "class");
  const taught = classes.reduce((n, s) => n + toMinutes(s.end) - toMinutes(s.start), 0);
  const saved = toMinutes(day.at(-1)!.end) - end;
  const left = taught - saved;
  if (!classes.length || left / classes.length < 15 || saved < 0) return null;
  const each = Math.floor(left / classes.length / 5) * 5;
  let spare = left - each * classes.length;
  let clock = toMinutes(day[0].start);
  let last: BellSlot | null = null;
  const squeezed = day.map((slot) => {
    if (last) clock += toMinutes(slot.start) - toMinutes(last.end);
    let length = toMinutes(slot.end) - toMinutes(slot.start);
    if (slot.kind === "class") {
      const extra = slot === classes.at(-1) ? spare : Math.min(spare, 5);
      length = each + extra;
      spare -= extra;
    }
    last = slot;
    const start = clock;
    clock += length;
    return { ...slot, start: clockOf(start), end: clockOf(clock) };
  });
  return [...early, ...squeezed];
};

export const sameSlots = (a: BellSlot[], b: BellSlot[]) =>
  a.length === b.length && a.every((s, i) => s.id === b[i].id && s.label === b[i].label && s.kind === b[i].kind && s.start === b[i].start && s.end === b[i].end && Boolean(s.optional) === Boolean(b[i].optional));

/** An id nothing else has, from a name. */
export const idFor = (name: string, taken: string[]) => {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "bells";
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) if (!taken.includes(`${base}-${n}`)) return `${base}-${n}`;
};
/** A name nothing else has, so two are never confused. */
export const nameFor = (name: string, taken: string[]) => {
  if (!taken.includes(name)) return name;
  for (let n = 2; ; n++) if (!taken.includes(`${name} ${n}`)) return `${name} ${n}`;
};

export const lastBell = (schedule: Pick<BellSchedule, "slots">) => scheduleSpan(schedule)?.end ?? null;
