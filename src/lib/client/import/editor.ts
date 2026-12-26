import { subjectId as slugOf, shortCode, editDistance } from "@/server/import/names"; // pure, and has to agree with the server about which subjects are the same
import { mergeWeek } from "@/lib/timetable/engine";
import type { BellSchedule, ImportDraft, ImportIssue, Lesson, Subject, Timetable, Week } from "@/lib/timetable/types";
import { SUBJECT_PALETTE } from "../palette";
import { keptColours, schoolName } from "./subjects";

/**
 * One week being put together, from a screenshot, by hand, or to change one that's saved. Everything here takes a week and gives
 * back a new one, so undo is only a list of the ones before.
 */

/** A slot in the week: the weekday, then the slot's id. "1HR", "35". */
export type Key = string;
export const keyOf = (weekday: number, slotId: string): Key => `${weekday}${slotId}`;
export const placeOf = (key: Key) => ({ weekday: Number(key[0]), slotId: key.slice(1) });

export type Details = { teacher: string | null; room: string | null };
export type Cell = Details & { subjectId: string };
/** Something the reader wasn't sure of. It goes once the student has looked at it. */
export type Flag = { key: Key; field: ImportIssue["field"]; message: string };

export type WeekDraft = {
  subjects: Subject[];
  cells: Record<Key, Cell>;
  flags: Flag[];
  /** The teacher and room each subject was last given, for the next time it's placed. */
  last: Record<string, Details>;
  /** Subjects renamed or recoloured here, so that saving keeps it. */
  changed: string[];
};

export const EMPTY: WeekDraft = { subjects: [], cells: {}, flags: [], last: {}, changed: [] };
const NOTHING: Details = { teacher: null, room: null };

export const MAX = { name: 60, teacher: 60, room: 24, subjects: 40 } as const;

const tidy = (text: string | null | undefined) => text?.replace(/\s+/g, " ").trim() || null;
const without = <T>(record: Record<string, T>, key: string): Record<string, T> => {
  const rest = { ...record };
  delete rest[key];
  return rest;
};

// ---- Starting points ------------------------------------------------------------------------------------------------------

/** What the reader found. Issues about one slot become flags, and the rest are about the picture as a whole. */
export const fromImport = (draft: ImportDraft, schedule: BellSchedule): { week: WeekDraft; notices: string[]; weekNote: string | null } => {
  const cells: Record<Key, Cell> = Object.fromEntries(
    draft.lessons.map((l): [Key, Cell] => [keyOf(l.weekday, l.slotId), { subjectId: l.subjectId, teacher: l.teacher ?? null, room: l.room ?? null }]),
  );
  // Sport that starts in roll call is one class with the period after it, but a portal only prints who and where on the bigger half.
  schedule.slots.forEach((slot, i) => {
    const after = schedule.slots[i + 1];
    if (slot.kind !== "home" || !after) return;
    for (const weekday of [1, 2, 3, 4, 5]) {
      const [cell, next] = [cells[keyOf(weekday, slot.id)], cells[keyOf(weekday, after.id)]];
      if (cell && !cell.teacher && !cell.room && next?.subjectId === cell.subjectId) cells[keyOf(weekday, slot.id)] = { ...next };
    }
  });
  const flags = draft.issues.flatMap((i): Flag[] => (i.weekday !== null && i.slotId !== null ? [{ key: keyOf(i.weekday, i.slotId), field: i.field, message: i.message }] : []));
  return {
    week: { ...EMPTY, subjects: draft.subjects, cells, flags },
    notices: [...new Set(draft.issues.filter((i) => i.field !== "week" && (i.weekday === null || i.slotId === null)).map((i) => i.message))],
    weekNote: draft.issues.find((i) => i.field === "week")?.message ?? null,
  };
};

const inBells = (schedule: BellSchedule) => {
  const ids = new Set(schedule.slots.map((s) => s.id));
  return (slotId: string) => ids.has(slotId);
};

/**
 * A saved week, to change it or to start the other one from. Every subject comes along, so either week can use them. Classes in a period
 * the school has since taken away stay out of sight, and `applyWeek` looks after them.
 */
export const fromTimetable = (timetable: Timetable | null, week: Week | null, schedule: BellSchedule): WeekDraft => {
  if (!timetable) return EMPTY;
  const has = inBells(schedule);
  const lessons = timetable.lessons.filter((l) => l.week === week && has(l.slotId));
  const last: Record<string, Details> = {};
  for (const l of [...timetable.lessons.filter((o) => o.week !== week), ...lessons]) {
    last[l.subjectId] = { teacher: l.teacher ?? last[l.subjectId]?.teacher ?? null, room: l.room ?? last[l.subjectId]?.room ?? null };
  }
  const cells = Object.fromEntries(lessons.map((l): [Key, Cell] => [keyOf(l.weekday, l.slotId), { subjectId: l.subjectId, teacher: l.teacher ?? null, room: l.room ?? null }]));
  return { ...EMPTY, subjects: timetable.subjects, cells, last };
};

/** A week kept from earlier, without anything in periods that have gone since. */
export const fitTo = (week: WeekDraft, schedule: BellSchedule): WeekDraft => {
  const has = inBells(schedule);
  const fits = (key: Key) => has(placeOf(key).slotId);
  return { ...week, cells: Object.fromEntries(Object.entries(week.cells).filter(([key]) => fits(key))), flags: week.flags.filter((f) => fits(f.key)) };
};

/** Whether there's anything to see in a saved week. */
export const hasClasses = (timetable: Timetable | null, week: Week, schedule: BellSchedule) => {
  const has = inBells(schedule);
  return Boolean(timetable?.lessons.some((l) => l.week === week && has(l.slotId)));
};

// ---- Asking about it ----------------------------------------------------------------------------------------------------------

export const subjectOf = (week: WeekDraft, id: string | null | undefined): Subject | null => week.subjects.find((s) => s.id === id) ?? null;
export const classesOf = (week: WeekDraft, subjectId: string): Key[] => Object.keys(week.cells).filter((key) => week.cells[key].subjectId === subjectId);
export const countClasses = (week: WeekDraft) => Object.keys(week.cells).length;

/** Where the flags are, in the order a week goes. */
export const flaggedKeys = (week: WeekDraft, schedule: BellSchedule): Key[] => {
  const order = new Map(schedule.slots.map((slot, i) => [slot.id, i]));
  const rank = (key: Key) => placeOf(key).weekday * 100 + (order.get(placeOf(key).slotId) ?? 99);
  return [...new Set(week.flags.map((f) => f.key))].sort((a, b) => rank(a) - rank(b));
};
export const flagsAt = (week: WeekDraft, key: Key) => week.flags.filter((f) => f.key === key);

/** The next flag after a slot, going round to the start again. */
export const nextFlag = (week: WeekDraft, schedule: BellSchedule, after: Key | null): Key | null => {
  const keys = flaggedKeys(week, schedule);
  if (!keys.length) return null;
  const all = orderedKeys(schedule);
  const from = after ? all.indexOf(after) : -1;
  return keys.find((key) => all.indexOf(key) > from) ?? keys[0];
};

/** Every slot in the week, day by day. */
export const orderedKeys = (schedule: BellSchedule): Key[] => [1, 2, 3, 4, 5].flatMap((weekday) => schedule.slots.map((slot) => keyOf(weekday, slot.id)));

/** The teacher and room to start with when a subject is placed. */
export const detailsFor = (week: WeekDraft, subjectId: string): Details => {
  if (week.last[subjectId]) return week.last[subjectId];
  const own = classesOf(week, subjectId).map((key) => week.cells[key]);
  const common = (pick: (cell: Cell) => string | null) => {
    const counts = new Map<string, number>();
    for (const cell of own) {
      const value = pick(cell);
      if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  return own.length ? { teacher: common((c) => c.teacher), room: common((c) => c.room) } : NOTHING;
};

// ---- Changing it ----------------------------------------------------------------------------------------------------------------

const settled = (week: WeekDraft, key: Key, field?: Flag["field"]) =>
  week.flags.some((f) => f.key === key && (!field || f.field === field)) ? week.flags.filter((f) => f.key !== key || (field !== undefined && f.field !== field)) : week.flags;

/** "That's right": nothing more to say about this slot. */
export const settle = (week: WeekDraft, key: Key): WeekDraft => ({ ...week, flags: settled(week, key) });

/** Puts a subject in a slot, with the teacher and room it last had. */
export const put = (week: WeekDraft, key: Key, subjectId: string, details: Details = detailsFor(week, subjectId)): WeekDraft => {
  if (!subjectOf(week, subjectId)) return week;
  return { ...week, cells: { ...week.cells, [key]: { subjectId, teacher: details.teacher, room: details.room } }, flags: settled(week, key) };
};

/** Changes one class's teacher or room. */
export const edit = (week: WeekDraft, key: Key, patch: Partial<Details>): WeekDraft => {
  const cell = week.cells[key];
  if (!cell) return week;
  const next = { ...cell, ...patch };
  let flags = week.flags;
  for (const field of ["teacher", "room"] as const) if (field in patch) flags = settled({ ...week, flags }, key, field);
  return { ...week, cells: { ...week.cells, [key]: next }, flags, last: { ...week.last, [cell.subjectId]: { teacher: next.teacher, room: next.room } } };
};

/** The other classes in a subject that had the same teacher (or room) this one had, so one correction can fix them all. */
export const sameAs = (week: WeekDraft, key: Key, field: keyof Details, was: string | null): Key[] => {
  const cell = week.cells[key];
  if (!cell || cell[field] === was) return [];
  return classesOf(week, cell.subjectId).filter((other) => other !== key && week.cells[other][field] === was);
};
export const editMany = (week: WeekDraft, keys: Key[], patch: Partial<Details>) => keys.reduce((w, key) => edit(w, key, patch), week);

/** Changes a subject's usual teacher or room, and every class that had the old one. Classes given their own keep it. */
export const editSubjectDetails = (week: WeekDraft, subjectId: string, patch: Partial<Details>): WeekDraft => {
  const before = detailsFor(week, subjectId);
  const cells = { ...week.cells };
  for (const key of classesOf(week, subjectId)) {
    for (const field of ["teacher", "room"] as const) {
      if (field in patch && cells[key][field] === before[field]) cells[key] = { ...cells[key], [field]: patch[field] ?? null };
    }
  }
  return { ...week, cells, last: { ...week.last, [subjectId]: { ...before, ...patch } } };
};

export const clear = (week: WeekDraft, key: Key): WeekDraft =>
  week.cells[key] || flagsAt(week, key).length ? { ...week, cells: without(week.cells, key), flags: settled(week, key) } : week;

/** Moves a class. If something's already there, the two change places. */
export const move = (week: WeekDraft, from: Key, to: Key): WeekDraft => {
  if (from === to || !week.cells[from]) return week;
  const { [from]: moving, [to]: there } = week.cells;
  const cells = { ...without(week.cells, from), [to]: moving, ...(there && { [from]: there }) };
  // Doubts about when it was are answered. Doubts about the teacher or room go with it.
  const flags = week.flags.flatMap((f): Flag[] => {
    if (f.key !== from && f.key !== to) return [f];
    if (f.field === "slot" || (f.key === to && !there)) return [];
    return [{ ...f, key: f.key === from ? to : from }];
  });
  return { ...week, cells, flags };
};

/** Far apart first, so the first few subjects someone adds can't be mistaken for each other. Stone comes last. */
const SPREAD = [6, 0, 4, 9, 1, 11, 8, 3, 10, 5, 2, 7];
const newColour = (used: number[], usual?: number, kept: number[] = []) => {
  if (usual !== undefined && !used.includes(usual)) return usual;
  const uses = SUBJECT_PALETTE.map((_, i) => Math.max(used.filter((c) => c === i).length, kept.includes(i) ? 1 : 0));
  return SPREAD.find((i) => uses[i] === Math.min(...uses))!;
};

export const isBlank = (name: string) => !tidy(name);

/**
 * Finds a subject by name, or makes it. `known` are the ones they already have, whose colours and short names carry over. With a year
 * group, one the school teaches gets the id and colour a screenshot would give it, even if they'd rather call it something else.
 */
export const addSubject = (week: WeekDraft, name: string, known: Subject[] = [], yearGroup?: number): { week: WeekDraft; id: string } | null => {
  const clean = tidy(name)?.slice(0, MAX.name).trim();
  if (!clean) return null;
  const official = yearGroup === undefined ? null : schoolName(clean, yearGroup);
  const id = slugOf(official?.name ?? clean);
  const same = (s: Subject) => s.id === id || s.name.toLowerCase() === clean.toLowerCase();
  const here = week.subjects.find(same);
  if (here) return { week, id: here.id };
  if (week.subjects.length >= MAX.subjects) return null;
  const mine = known.find(same);
  if (mine) return { week: { ...week, subjects: [...week.subjects, mine] }, id: mine.id };
  const made: Subject = { id, name: clean, short: shortCode(clean, new Set(week.subjects.map((s) => s.short))), colour: newColour(week.subjects.map((s) => s.colour), official?.colour, yearGroup === undefined ? [] : keptColours(yearGroup)) };
  return { week: { ...week, subjects: [...week.subjects, made] }, id };
};

const swapId = <T>(record: Record<string, T>, from: string, to: string): Record<string, T> => (from in record ? { ...without(record, from), [to]: record[from] } : record);

/**
 * Renames a subject everywhere it's used. Taking another subject's name joins the two. The id stays the same, because it's how the
 * other week's screenshot finds this subject, unless this only puts a misread letter right.
 */
export const rename = (week: WeekDraft, id: string, name: string, saved: Subject[] = []): { week: WeekDraft; id: string } => {
  const subject = subjectOf(week, id);
  const clean = tidy(name)?.slice(0, MAX.name).trim();
  if (!subject || !clean || clean === subject.name) return { week, id };
  const other = week.subjects.find((s) => s.id !== id && (s.name.toLowerCase() === clean.toLowerCase() || s.id === slugOf(clean)));
  const point = (to: string) => Object.fromEntries(Object.entries(week.cells).map(([key, cell]) => [key, cell.subjectId === id ? { ...cell, subjectId: to } : cell]));
  if (other) {
    return { week: { ...week, subjects: week.subjects.filter((s) => s.id !== id), cells: point(other.id), last: without(week.last, id), changed: week.changed.filter((c) => c !== id) }, id: other.id };
  }
  const misread = !saved.some((s) => s.id === id) && editDistance(subject.name.toLowerCase(), clean.toLowerCase(), 2) <= 2;
  const nextId = misread ? slugOf(clean) : id;
  const taken = new Set(week.subjects.filter((s) => s.id !== id).map((s) => s.short));
  const next: Subject = { ...subject, id: nextId, name: clean, short: shortCode(clean, taken) };
  return {
    week: {
      ...week,
      subjects: week.subjects.map((s) => (s.id === id ? next : s)),
      cells: nextId === id ? week.cells : point(nextId),
      last: nextId === id ? week.last : swapId(week.last, id, nextId),
      changed: [...new Set([...week.changed.filter((c) => c !== id), nextId])],
    },
    id: nextId,
  };
};

export const recolour = (week: WeekDraft, id: string, colour: number): WeekDraft => ({
  ...week,
  subjects: week.subjects.map((s) => (s.id === id ? { ...s, colour } : s)),
  changed: [...new Set([...week.changed, id])],
});

/** Takes a subject away, and its classes with it. */
export const removeSubject = (week: WeekDraft, id: string): WeekDraft => {
  const gone = new Set(classesOf(week, id));
  return {
    ...week,
    subjects: week.subjects.filter((s) => s.id !== id),
    cells: Object.fromEntries(Object.entries(week.cells).filter(([key]) => !gone.has(key))),
    flags: week.flags.filter((f) => !gone.has(f.key)),
    last: without(week.last, id),
    changed: week.changed.filter((c) => c !== id),
  };
};

// ---- Undo ---------------------------------------------------------------------------------------------------------------------------

export type History = { past: WeekDraft[]; now: WeekDraft; future: WeekDraft[]; /** What the last change was part of. */ tag: string | null };
const DEPTH = 100;

export const startHistory = (now: WeekDraft): History => ({ past: [], now, future: [], tag: null });
/** Changes with the same tag, one after another, undo together: every letter of a name, or everything one drag painted. */
export const record = (history: History, next: WeekDraft, tag: string | null = null): History => {
  if (next === history.now) return history;
  const joins = tag !== null && tag === history.tag;
  return { past: joins ? history.past : [...history.past.slice(1 - DEPTH), history.now], now: next, future: [], tag };
};
export const undo = (h: History): History => (h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, future: [h.now, ...h.future], tag: null } : h);
export const redo = (h: History): History => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1), tag: null } : h);

// ---- Saving --------------------------------------------------------------------------------------------------------------------------

export const toLessons = (week: WeekDraft, schedule: BellSchedule): Omit<Lesson, "week">[] =>
  orderedKeys(schedule).flatMap((key) => {
    const cell = week.cells[key];
    if (!cell || !subjectOf(week, cell.subjectId)) return [];
    return [{ ...placeOf(key), subjectId: cell.subjectId, teacher: tidy(cell.teacher)?.slice(0, MAX.teacher) ?? null, room: tidy(cell.room)?.slice(0, MAX.room) ?? null }];
  });

/**
 * The timetable with this week in it, and the other week as it was. `mergeWeek` keeps the names and colours already saved, which is
 * right for a screenshot, so what was changed here goes on top. Null when that leaves nothing at all.
 *
 * Classes this week has in periods the school has taken away can't be seen here, so they aren't this student's to lose: they're kept,
 * and they're back if the period is. Unless `replacing`, when a new picture is the whole of the week, or there's nothing left in it.
 */
export const applyWeek = (
  existing: Timetable | null,
  letter: Week,
  week: WeekDraft,
  schedule: BellSchedule,
  year: { yearGroup: number; schoolYear: number },
  { replacing = false }: { replacing?: boolean } = {},
): Timetable | null => {
  const has = inBells(schedule);
  const lessons = toLessons(week, schedule);
  const current = existing?.schoolYear === year.schoolYear && existing.yearGroup === year.yearGroup ? existing : null;
  const unseen = replacing || !lessons.length ? [] : (current?.lessons.filter((l) => l.week === letter && !has(l.slotId)) ?? []);
  const merged = mergeWeek(existing, letter, { subjects: week.subjects, lessons: [...lessons, ...unseen] }, year);
  if (!merged.lessons.length) return null;
  const mine = new Map(week.subjects.filter((s) => week.changed.includes(s.id)).map((s) => [s.id, s]));
  return { ...merged, subjects: merged.subjects.map((s) => mine.get(s.id) ?? s) };
};
