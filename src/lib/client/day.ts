import { hasWeek, momentAt, nextSchoolDay, resolveDay, termAt, type Context, type DaySlot, type Moment, type SchoolDay } from "@/lib/timetable/engine";
import { addDays, daysBetween, weekdayOf } from "@/lib/timetable/time";
import type { SchoolData } from "@/lib/timetable/types";
import { curly, dayMonth, duration, listTime, longDate, sayRoom, sayTime, weekdayName } from "./format";

/**
 * What Today shows, worked out from the engine: which day is listed, what the big number is, and what the ring is doing.
 * Pure, so every state can be tested. The words live here too.
 */

// ---- Blocks: slots as a student thinks of them -----------------------------------------------------------------------------

export type Block = DaySlot & {
  /** Every slot this covers. More than one for a double. */
  ids: string[];
  /** "1", or "1-2" for a double. Null for breaks. */
  number: string | null;
};

const numberOf = (slot: DaySlot) => (slot.kind === "class" ? (/(\d+)\s*$/.exec(slot.label)?.[1] ?? slot.id) : null);
/** Roll call with something else timetabled over it, like sport on a Thursday, is a class. */
const asTaught = (slot: DaySlot): DaySlot =>
  slot.kind === "home" && slot.subject && slot.subject.name.toLowerCase() !== slot.label.toLowerCase() ? { ...slot, kind: "class" } : slot;

/** The day with doubles joined up: the same class, in the same room, with no more than a bell between. */
export const toBlocks = (slots: DaySlot[]): Block[] =>
  slots.reduce<Block[]>((blocks, raw) => {
    const slot = asTaught(raw);
    const last = blocks.at(-1);
    if (
      last && slot.lesson && last.lesson && slot.kind === "class" && last.kind === "class" && slot.start - last.end <= 5 &&
      slot.lesson.subjectId === last.lesson.subjectId && (slot.lesson.room ?? null) === (last.lesson.room ?? null)
    ) {
      const numbers = [last.number, numberOf(raw)].filter(Boolean);
      blocks[blocks.length - 1] = { ...last, end: slot.end, ids: [...last.ids, slot.id], number: numbers.length > 1 ? `${numbers[0]?.split("-")[0]}-${numbers[1]}` : (numbers[0] ?? null) };
      return blocks;
    }
    blocks.push({ ...slot, ids: [slot.id], number: numberOf(raw) });
    return blocks;
  }, []);

export type Now = { phase: Moment["phase"] | "free"; block: Block | null; next: Block | null; until: number | null; progress: number };

/** Where the day is up to, with free periods told apart from classes. */
export const nowIn = (blocks: Block[], minutes: number, known: boolean): Now => {
  const moment = momentAt(blocks, minutes);
  const find = (slot: DaySlot | null) => blocks.find((b) => b.id === slot?.id) ?? null;
  const block = find(moment.current);
  return {
    phase: known && moment.phase === "class" && !block?.lesson ? "free" : moment.phase,
    block,
    next: find(moment.next),
    until: moment.until,
    progress: moment.progress,
  };
};

export const nameOf = (block: Block, known = true) => block.subject?.name ?? (block.kind !== "class" ? block.label : known ? "Free period" : block.label);
export const roomOf = (block: Block | null) => block?.lesson?.room ?? null;
/** "Science, 217" */
const nameAndRoom = (block: Block, known: boolean) => (roomOf(block) ? `${nameOf(block, known)}, ${roomOf(block)}` : nameOf(block, known));
const firstClass = (blocks: Block[]) => blocks.find((b) => b.lesson && b.kind === "class") ?? blocks[0] ?? null;

// ---- Days --------------------------------------------------------------------------------------------------------------------

/** The next or previous day worth looking at: weekdays in term, skipping over weekends and holidays. */
export const stepDay = (context: Context, from: string, by: 1 | -1): string | null => {
  for (let i = 1; i <= 120; i++) {
    const date = addDays(from, i * by);
    if (weekdayOf(date) <= 5 && termAt(context.school, date)) return date;
  }
  return null;
};

export type Holidays = { name: string; from: string; to: string; back: string; daysLeft: number; fraction: number };

export const holidaysAt = (school: SchoolData, date: string): Holidays | null => {
  const ordered = [...school.terms].sort((a, b) => a.start.localeCompare(b.start));
  const next = ordered.find((t) => t.start > date);
  if (!next || termAt(school, date)) return null;
  const before = ordered.filter((t) => t.end < date).at(-1);
  const from = before ? addDays(before.end, 1) : date;
  const month = Number(next.start.slice(5, 7));
  const name = month <= 2 ? "Summer holidays" : month <= 5 ? "Autumn holidays" : month <= 8 ? "Winter holidays" : "Spring holidays";
  const daysLeft = daysBetween(date, next.start);
  return { name, from, to: addDays(next.start, -1), back: next.start, daysLeft, fraction: daysBetween(from, date) / Math.max(1, daysBetween(from, next.start)) };
};

/** "week 4B" */
export const weekLabel = (day: Pick<SchoolDay, "week" | "weekNumber">) => (day.week && day.weekNumber ? `week ${day.weekNumber}${day.week}` : null);

// ---- Today -------------------------------------------------------------------------------------------------------------------

/** The words in the middle of the ring. `big` is counted down to when it's a time, and otherwise shown as it is. */
export type Focus = {
  key: string;
  above: string;
  big: { until: number } | { text: string; unit?: string };
  below: string | null;
  /** How the big text reads out loud, when that isn't obvious. */
  spoken?: string;
};

export type RingState =
  | { kind: "day"; blocks: Block[]; known: boolean; live: boolean }
  | { kind: "rest"; lit: boolean; /** When the last bell went, for the moment after it. */ bell?: number }
  | { kind: "holidays"; fraction: number };

export type Gap = "no-timetable" | "old-timetable" | "missing-week" | null;

export type TodayView = {
  now: { date: string; minutes: number };
  today: SchoolDay;
  /** The day being listed: today, one they've gone to, or the next day with school. */
  shown: SchoolDay;
  blocks: Block[];
  /** The student's timetable covers the listed day, so an empty period really is free. */
  known: boolean;
  /** Today is listed and school's on or coming up. */
  live: boolean;
  /** They've gone to another day. */
  away: boolean;
  state: "before" | "class" | "free" | "home" | "break" | "gap" | "after" | "weekend" | "off" | "holidays" | "unknown" | "other";
  title: string;
  subtitle: string;
  /** Names the listed day when it isn't the one in the title. */
  heading: { title: string; detail: string } | null;
  focus: Focus;
  ring: RingState;
  gap: Gap;
  /** The year a missing timetable is for. */
  year: number;
  holidays: Holidays | null;
  /** From midnight to five, a word about the time. */
  night: { headline: string; detail: string } | null;
};

type Input = { context: Context; now: { date: string; minutes: number }; selected?: string | null; clock24?: boolean };

const dayDetail = (day: SchoolDay, withWeekday = false) => [withWeekday ? longDate(day.date) : dayMonth(day.date), weekLabel(day)].filter(Boolean).join(", ");

const gapFor = (context: Context, day: SchoolDay): Gap => {
  if (!context.timetable?.lessons.length) return "no-timetable";
  if (context.timetable.schoolYear !== Number(day.date.slice(0, 4))) return "old-timetable";
  return day.week && !hasWeek(context.timetable, day.week) ? "missing-week" : null;
};

export const todayView = ({ context, now, selected = null, clock24 = false }: Input): TodayView => {
  const today = resolveDay(context, now.date);
  const todayBlocks = toBlocks(today.slots);
  const hasToday = today.status === "school" && todayBlocks.length > 0;
  const done = hasToday && now.minutes >= todayBlocks[todayBlocks.length - 1].end;
  const away = selected !== null && selected !== now.date;
  const holidays = today.status === "holidays" || today.status === "weekend" ? holidaysAt(context.school, now.date) : null;

  // Once today's over, or if there wasn't any school, the next day with some is more use.
  const next = hasToday && !done ? null : nextSchoolDay(context, addDays(now.date, 1));
  const shown = away ? resolveDay(context, selected) : selected === now.date ? today : (next ?? today);
  const blocks = toBlocks(shown.slots);
  const known = shown.status === "school" && !shown.missingWeek;
  const live = shown.date === now.date && hasToday && !done;
  const list = (m: number) => listTime(m, clock24);
  // Past midnight it has a word with you.
  const small = now.minutes < 5 * 60;
  const firstToday = hasToday ? firstClass(todayBlocks) : null;
  const night = !small ? null : firstToday
    ? { headline: "Go to bed", detail: `${nameOf(firstToday, !today.missingWeek)} starts in ${duration(firstToday.start - now.minutes)}.` }
    : { headline: "Still up?", detail: "No school today, so carry on." };
  const base = {
    now, today, shown, blocks, known, live, away, holidays, night,
    gap: gapFor(context, shown),
    year: Number(shown.date.slice(0, 4)),
  };

  const first = firstClass(blocks);
  const bellTime = first ? list(first.start) : "";
  const soon = daysBetween(now.date, shown.date);
  const dayName = soon === 1 ? "Tomorrow" : soon > 1 && soon < 7 ? weekdayName(shown.date) : dayMonth(shown.date);
  const nextFocus = (key: string): Focus =>
    first
      ? { key, above: dayName, big: { text: bellTime }, below: nameAndRoom(first, known), spoken: `${sayTime(first.start, clock24)}` }
      : { key, above: dayName, big: { text: "–" }, below: null, spoken: "nothing on" };

  // ---- Looking at another day
  if (away || (selected === now.date && !live)) {
    const other = shown.date === now.date ? "today" : "other";
    const off = shown.status !== "school";
    return {
      ...base,
      state: "other",
      title: weekdayName(shown.date),
      subtitle: dayDetail(shown),
      heading: null,
      focus: off
        ? { key: `${other}-off`, above: shown.label ? curly(shown.label) : "No school", big: { text: "Off" }, below: null, spoken: "No school" }
        : { ...nextFocus(`${other}-${shown.date}`), above: "First bell" },
      ring: off || !blocks.length ? { kind: "rest", lit: false } : { kind: "day", blocks, known, live: false },
    };
  }

  // ---- School's on today
  if (live) {
    const at = nowIn(todayBlocks, now.minutes, known);
    const day = { ...base, title: night?.headline ?? weekdayName(now.date), subtitle: night ? `${longDate(now.date)}. ${night.detail}` : dayDetail(today), heading: null, ring: { kind: "day", blocks, known, live: true } as RingState };
    const then = at.next ? nameAndRoom(at.next, known) : null;
    const key = `${now.date}-${at.phase}-${at.block?.id ?? at.next?.id}`;
    const until = at.until ?? 0;
    switch (at.phase) {
      case "before":
        return {
          ...day,
          state: "before",
          focus: first ? { key, above: nameOf(first, known), big: { until: first.start }, below: roomOf(first) ? `starts ${list(first.start)}, ${sayRoom(roomOf(first)!)}` : `starts ${list(first.start)}` } : nextFocus(key),
        };
      case "gap": {
        // There's nowhere to be but the next room, so the room is the big number.
        const room = roomOf(at.next);
        return {
          ...day,
          state: "gap",
          focus: room && at.next
            ? { key, above: nameOf(at.next, known), big: { text: room }, below: `starts ${list(until)}`, spoken: sayRoom(room) }
            : { key, above: at.next ? nameOf(at.next, known) : "Next", big: { until }, below: `starts ${list(until)}` },
        };
      }
      case "class": {
        const room = roomOf(at.block);
        return { ...day, state: "class", focus: { key, above: at.block ? nameOf(at.block, known) : "", big: { until }, below: room ? `until ${list(until)}, ${sayRoom(room)}` : `until ${list(until)}` } };
      }
      default: {
        const above = at.phase === "free" ? "Free period" : (at.block?.label ?? "");
        const lunch2 = at.next?.kind === "break" ? `then ${at.next.label} until ${list(at.next.end)}` : null;
        return {
          ...day,
          state: at.phase === "free" ? "free" : at.phase === "home" ? "home" : "break",
          focus: { key, above, big: { until }, below: lunch2 ?? (then ? `then ${then}` : `until ${list(until)}`) },
        };
      }
    }
  }

  // ---- No more school today
  const heading = next ? { title: soon === 1 ? "Tomorrow" : soon < 7 ? weekdayName(next.date) : "First day back", detail: dayDetail(next, soon === 1 || soon >= 7) } : null;
  const ringAtRest: RingState = { kind: "rest", lit: false };

  if (hasToday) {
    const termOver = today.term?.end === now.date || (next !== null && next.term?.id !== today.term?.id);
    const friday = weekdayOf(now.date) === 5;
    const longWeekend = !termOver && next !== null && daysBetween(now.date, next.date) > 3;
    return {
      ...base,
      state: "after",
      title: termOver ? "Enjoy the break" : longWeekend ? "Enjoy the long weekend" : friday ? "Enjoy the weekend" : `That’s ${weekdayName(now.date)} done`,
      subtitle: dayDetail(today, true),
      heading,
      focus: termOver && soon > 6
        ? { key: "break", above: "Holidays", big: { text: String(soon - 1) }, below: "days off", spoken: `${soon - 1} days` }
        : next ? nextFocus(`after-${now.date}`) : { key: "after", above: "School’s out", big: { text: list(todayBlocks.at(-1)?.end ?? 0) }, below: "last bell" },
      ring: { kind: "rest", lit: true, bell: todayBlocks.at(-1)?.end },
    };
  }
  if (holidays) {
    return {
      ...base,
      state: "holidays",
      title: holidays.name,
      subtitle: longDate(now.date),
      heading: next ? { title: "First day back", detail: dayDetail(next, true) } : null,
      focus:
        holidays.daysLeft === 1
          ? nextFocus("holidays-last")
          : { key: "holidays", above: "Holidays", big: { text: String(holidays.daysLeft) }, below: "days left", spoken: `${holidays.daysLeft} days` },
      ring: { kind: "holidays", fraction: holidays.fraction },
    };
  }
  if (today.status === "off") {
    return { ...base, state: "off", title: today.label ? curly(today.label) : "No school today", subtitle: `${longDate(now.date)}, no school`, heading, focus: nextFocus("off"), ring: ringAtRest };
  }
  if (today.status === "weekend") {
    return { ...base, state: "weekend", title: weekdayName(now.date), subtitle: dayMonth(now.date), heading, focus: nextFocus("weekend"), ring: ringAtRest };
  }
  return {
    ...base,
    state: "unknown",
    title: weekdayName(now.date),
    subtitle: dayMonth(now.date),
    heading,
    // Past the last term we know about. Today's date is the one thing that's certain.
    focus: { key: "unknown", above: weekdayName(now.date), big: { text: String(Number(now.date.slice(8))) }, below: dayMonth(now.date).split(" ")[1] },
    ring: ringAtRest,
  };
};

/** The words in the ring while someone's dragging it. */
export const scrubFocus = (blocks: Block[], known: boolean, minutes: number, clock24: boolean): Focus => {
  const at = nowIn(blocks, minutes, known);
  const time = listTime(minutes, clock24);
  const block = at.block ?? at.next;
  const above = at.phase === "before" ? "Before school" : at.phase === "after" ? "After school" : at.phase === "gap" && at.next ? `Off to ${nameOf(at.next, known)}` : block ? nameOf(block, known) : "";
  const room = roomOf(block);
  return { key: `scrub-${at.phase}-${block?.id}`, above, big: { text: time }, below: at.phase === "after" ? null : room ? sayRoom(room).replace(/^r/, "R") : at.phase === "class" || at.phase === "free" ? (block?.label ?? null) : null };
};
