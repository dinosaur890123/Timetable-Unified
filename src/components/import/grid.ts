import { keyOf, type Key, type WeekDraft } from "@/lib/client/import/editor";
import { WEEKDAYS } from "@/lib/client/format";
import { toMinutes } from "@/lib/timetable/time";
import type { BellSchedule, SlotKind } from "@/lib/timetable/types";

/** The week as slots to fill: every period of every day, whether or not there's anything in it. */

export type GridSlot = { id: string; label: string; kind: SlotKind; start: number; end: number };
export type GridDay = { weekday: number; name: string };

export const DAYS: GridDay[] = WEEKDAYS.map((name, i) => ({ weekday: i + 1, name }));

/** Periods 0 and 6 only take up room when someone has a class then, or has asked for them. */
export const slotsFor = (schedule: BellSchedule, week: WeekDraft, optional: boolean): GridSlot[] =>
  schedule.slots
    .filter((s) => optional || !s.optional || DAYS.some((d) => usedAt(week, keyOf(d.weekday, s.id))))
    .map((s) => ({ id: s.id, label: s.label, kind: s.kind, start: toMinutes(s.start), end: toMinutes(s.end) }));

const usedAt = (week: WeekDraft, key: Key) => key in week.cells || week.flags.some((f) => f.key === key);

export const spanOf = (slots: GridSlot[]) => ({ from: slots[0].start, to: slots.at(-1)!.end });

/** Breaks are gaps, unless the reader put a class in one. */
export const canFill = (slot: GridSlot, week: WeekDraft, key: Key) => slot.kind !== "break" || usedAt(week, key);

/** Where an arrow key goes from a slot. */
export const step = (from: Key, by: string, slots: GridSlot[], week: WeekDraft): Key | null => {
  const [weekday, slotId] = [Number(from[0]), from.slice(1)];
  const across = by === "ArrowLeft" ? -1 : by === "ArrowRight" ? 1 : 0;
  if (across) {
    const next = weekday + across;
    if (next < 1 || next > 5) return null;
    const slot = slots.find((s) => s.id === slotId)!;
    return canFill(slot, week, keyOf(next, slotId)) ? keyOf(next, slotId) : null;
  }
  const open = slots.filter((s) => canFill(s, week, keyOf(weekday, s.id)));
  const at = open.findIndex((s) => s.id === slotId);
  const to = by === "ArrowUp" ? open[at - 1] : by === "ArrowDown" ? open[at + 1] : by === "Home" ? open[0] : by === "End" ? open.at(-1) : null;
  return to ? keyOf(weekday, to.id) : null;
};

/** The next empty period, down the day and then on to the next one. Roll call is skipped, because it fills itself in. */
export const nextEmpty = (from: Key, slots: GridSlot[], week: WeekDraft): Key | null => {
  const all = DAYS.flatMap((d) => slots.filter((s) => s.kind === "class").map((s) => keyOf(d.weekday, s.id)));
  const order = DAYS.flatMap((d) => slots.map((s) => keyOf(d.weekday, s.id)));
  return all.find((key) => order.indexOf(key) > order.indexOf(from) && !week.cells[key]) ?? null;
};
