import type { SchoolUsage } from "@/lib/api/contract";
import { joinDays, lettersSwapped, sayRange, sayYears, termName } from "@/lib/timetable/changes";
import { nextSchoolDay, resolveDay, scheduleFor, supportedYears, termAt, weekLetterAt, weekNumberAt } from "@/lib/timetable/engine";
import { addDays, daysBetween, mondayOf, weekdayOf } from "@/lib/timetable/time";
import type { BellSchedule, CalendarDay, SchoolData, Term, Week } from "@/lib/timetable/types";
import { curly, mediumDate, plural, relativeDay, weekdayName } from "../format";
import { slotProblems } from "./bells";

/** What the Bells and dates pages work out: whether the parts agree, what a change does to people, and which week it is. */

export const YEARS = [7, 8, 9, 10, 11, 12];
const isDate = (date: string) => /^\d{4}-\d\d-\d\d$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`));
export const sortTerms = (terms: Term[]) => [...terms].sort((a, b) => a.start.localeCompare(b.start));

// ---- What stops it saving ------------------------------------------------------------------------------------------------------

export type Where = { schedule: string } | { term: string } | { day: CalendarDay };
export type Problem = { where: Where; message: string };

export const termProblems = (term: Term, terms: Term[]): { field: "name" | "start" | "end" | "weekOne"; message: string }[] => {
  const problems: ReturnType<typeof termProblems> = [];
  if (!term.name.trim()) problems.push({ field: "name", message: "It needs a name." });
  if (!isDate(term.start)) problems.push({ field: "start", message: "Choose the first day." });
  if (!isDate(term.end)) problems.push({ field: "end", message: "Choose the last day." });
  if (problems.some((p) => p.field !== "name")) return problems;
  if (term.end < term.start) problems.push({ field: "end", message: "It ends before it starts." });
  if (weekdayOf(term.weekOne) !== 1) problems.push({ field: "weekOne", message: "Week 1 has to start on a Monday." });
  else if (term.weekOne > term.end) problems.push({ field: "weekOne", message: "Week 1 is after the term ends." });
  const clash = terms.find((t) => t.id !== term.id && isDate(t.start) && isDate(t.end) && t.start <= term.end && t.end >= term.start);
  if (clash) problems.push({ field: "start", message: `It overlaps ${termName(clash)}.` });
  return problems;
};

/** Allowed, but probably a slip. */
export const termDoubts = (term: Term): string[] => {
  const doubts: string[] = [];
  const weeks = Math.ceil(daysBetween(term.start, term.end) / 7);
  if (term.end >= term.start && (weeks < 5 || weeks > 14)) doubts.push(`That’s ${plural(weeks, "week")}. Most terms are 9 to 11.`);
  if (term.weekOne > term.start) doubts.push("Week 1 starts after students are back, so their first days have no week number.");
  else if (daysBetween(term.weekOne, term.start) > 13) doubts.push(`Week 1 is ${plural(Math.floor(daysBetween(term.weekOne, term.start) / 7), "week")} before students are back.`);
  if (weekdayOf(term.start) > 5) doubts.push(`It starts on a ${weekdayName(term.start)}.`);
  if (weekdayOf(term.end) > 5) doubts.push(`It ends on a ${weekdayName(term.end)}.`);
  return doubts;
};

export const schoolProblems = (school: SchoolData): Problem[] => {
  const problems: Problem[] = [];
  for (const schedule of school.schedules) {
    const name = schedule.name.trim() || "Bells with no name";
    if (!schedule.name.trim()) problems.push({ where: { schedule: schedule.id }, message: "Some bells need a name." });
    if (!schedule.slots.length) problems.push({ where: { schedule: schedule.id }, message: `${name}: there’s nothing in the day.` });
    for (const { message } of slotProblems(schedule.slots)) problems.push({ where: { schedule: schedule.id }, message: `${name}: ${message}` });
  }
  for (const term of school.terms) for (const { message } of termProblems(term, school.terms)) problems.push({ where: { term: term.id }, message: `${term.name.trim() || "A term"}: ${message}` });
  for (const { day } of joinDays(school.days)) {
    if (day.type === "bells" && !school.schedules.some((s) => s.id === day.scheduleId)) problems.push({ where: { day }, message: `${day.label}: choose which bells it runs to.` });
  }
  return problems;
};

/** Why a one-off day wouldn't do what it looks like it does. Null when it's fine. */
export const dayDoubt = (day: CalendarDay, school: SchoolData): string | null => {
  if (weekdayOf(day.date) > 5) return "That’s a weekend, so nobody will see it.";
  if (!termAt(school, day.date) && day.type !== "off") return "That isn’t in a term, so nobody will see it.";
  const years = day.yearGroups?.length ? day.yearGroups : YEARS;
  const other = school.days.find((d) => d !== day && d.date === day.date && d.type !== "note" && day.type !== "note" && (!d.yearGroups?.length || d.yearGroups.some((y) => years.includes(y))));
  return other ? `“${curly(other.label)}” is already on that day, and only one of them can count.` : null;
};

// ---- What a change does to people ------------------------------------------------------------------------------------------------

export type Effect = { tone: "warn" | "danger"; message: string };

const students = (usage: SchoolUsage, years: number[]) => usage.years.filter((y) => years.includes(y.yearGroup)).reduce((n, y) => n + y.students, 0);
const using = (usage: SchoolUsage, years: number[], slotId: string) => usage.slots.filter((s) => s.slotId === slotId && years.includes(s.yearGroup)).reduce((n, s) => n + s.students, 0);

/** Slots of these bells that students have classes in, and that wouldn't be there any more. */
export const lostSlots = (before: BellSchedule | undefined, after: BellSchedule, usage: SchoolUsage) =>
  (before?.slots ?? []).flatMap((slot) => {
    if (after.slots.some((s) => s.id === slot.id)) return [];
    const count = using(usage, after.yearGroups, slot.id);
    return count ? [{ slot, students: count }] : [];
  });

export const effects = (before: SchoolData, after: SchoolData, usage: SchoolUsage, now: { date: string; minutes: number }): Effect[] => {
  const found: Effect[] = [];
  const closed = supportedYears(before).filter((y) => !supportedYears(after).includes(y));
  for (const year of closed) {
    const n = students(usage, [year]);
    found.push({ tone: "danger", message: n ? `${plural(n, "student")} in Year ${year} will have no bells, so their days will be blank.` : `Nobody new can choose Year ${year}.` });
  }
  for (const schedule of after.schedules) {
    for (const { slot, students: n } of lostSlots(before.schedules.find((s) => s.id === schedule.id), schedule, usage)) {
      found.push({ tone: "danger", message: `${plural(n, "student has", "students have")} a class in ${slot.label}. ${n === 1 ? "It disappears from their timetable" : "Those disappear from their timetables"} unless you put the code ${slot.id} back.` });
    }
  }
  for (const term of after.terms) {
    const old = before.terms.find((t) => t.id === term.id);
    const swapped = usage.years.reduce((n, y) => n + y.swapped, 0);
    if (old && swapped && term.end >= now.date && lettersSwapped(old, term)) {
      found.push({ tone: "warn", message: `${plural(swapped, "student has", "students have")} already swapped weeks in their own settings. Theirs will be the wrong way round until they swap back.` });
      break;
    }
  }
  const today = changedOn(before, after, now.date);
  if (today) {
    const last = Math.max(0, ...supportedYears(after).flatMap((yearGroup) => resolveDay({ school: before, timetable: null, yearGroup }, now.date).slots.map((s) => s.end)));
    if (now.minutes < last) found.push({ tone: "warn", message: "This changes today, and students are using it right now." });
  }
  const seen = new Set<CalendarDay>(before.days);
  for (const range of joinDays(after.days.filter((d) => !seen.has(d) && !before.days.some((b) => JSON.stringify(b) === JSON.stringify(d))))) {
    if (range.to < now.date) found.push({ tone: "warn", message: `${sayRange(range)} has already been.` });
    else {
      const doubt = dayDoubt(range.day, after);
      if (doubt) found.push({ tone: "warn", message: `${sayRange(range)}: ${doubt.replace(/^T/, "t")}` });
    }
  }
  return found;
};

/** Whether any open year's day would be different on a date. */
export const changedOn = (before: SchoolData, after: SchoolData, date: string) =>
  supportedYears(after).some((yearGroup) => {
    const [a, b] = [before, after].map((school) => {
      const { status, week, label, slots } = resolveDay({ school, timetable: null, yearGroup }, date);
      return JSON.stringify([status, week, label, slots]);
    });
    return a !== b;
  });

// ---- Two admins at once --------------------------------------------------------------------------------------------------------------

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What each side made of one thing: whoever changed it wins, and `mine` if both did. */
const settle = <T,>(old: T, my: T, their: T): { value: T; clash: boolean } => (same(old, my) ? { value: their, clash: false } : { value: my, clash: !same(old, their) && !same(my, their) });

/** Two lots of changes to one day's bells. If it still has the same periods, each period is settled by itself. */
const settleBells = (old: BellSchedule, my: BellSchedule, their: BellSchedule): { value: BellSchedule; clash: boolean } => {
  const ids = (schedule: BellSchedule) => schedule.slots.map((slot) => slot.id).join("|");
  if (ids(old) !== ids(my) || ids(old) !== ids(their)) return settle(old, my, their);
  const slots = old.slots.map((slot, i) => settle(slot, my.slots[i], their.slots[i]));
  const name = settle(old.name, my.name, their.name);
  const years = settle(old.yearGroups, my.yearGroups, their.yearGroups);
  return { value: { ...my, name: name.value, yearGroups: years.value, slots: slots.map((s) => s.value) }, clash: name.clash || years.clash || slots.some((s) => s.clash) };
};

/**
 * Puts one admin's changes on top of another's. If both changed the same thing `mine` wins, and it's named in `clashes` so it can be
 * checked before it's saved.
 */
export const mergeSchools = (base: SchoolData, mine: SchoolData, theirs: SchoolData): { school: SchoolData; clashes: string[] } => {
  const clashes: string[] = [];
  const merge = <T extends { id: string }>(b: T[], m: T[], t: T[], name: (item: T) => string, both: (old: T, my: T, their: T) => { value: T; clash: boolean }): T[] => {
    const find = (list: T[], id: string) => list.find((x) => x.id === id);
    return [...new Set([...t, ...m].map((x) => x.id))].flatMap((id) => {
      const [old, my, their] = [find(b, id), find(m, id), find(t, id)];
      const { value, clash } = old && my && their ? both(old, my, their) : settle(old, my, their);
      if (clash) clashes.push(name((my ?? their ?? old)!));
      return value ? [value] : [];
    });
  };
  const has = (list: CalendarDay[], day: CalendarDay) => list.some((d) => same(d, day));
  return {
    school: {
      schedules: merge(base.schedules, mine.schedules, theirs.schedules, (s) => `the “${s.name}” bells`, settleBells),
      terms: sortTerms(merge(base.terms, mine.terms, theirs.terms, termName, settle)),
      days: [...theirs.days.filter((d) => !has(base.days, d) || has(mine.days, d)), ...mine.days.filter((d) => !has(base.days, d) && !has(theirs.days, d))].sort((a, b) => a.date.localeCompare(b.date)),
    },
    clashes,
  };
};

// ---- Terms and weeks -----------------------------------------------------------------------------------------------------------------

export type TermWeek = { monday: string; number: number; letter: Week; days: { date: string; inTerm: boolean; mark: CalendarDay["type"] | null; label: string | null }[] };

/** Every week of a term with its number and letter, from week 1 even if students aren't back yet. */
export const termWeeks = (term: Term, days: CalendarDay[]): TermWeek[] => {
  if (!isDate(term.start) || !isDate(term.end) || !isDate(term.weekOne) || term.end < term.start) return [];
  const weeks: TermWeek[] = [];
  const first = term.weekOne < term.start && daysBetween(term.weekOne, term.start) < 35 ? mondayOf(term.weekOne) : mondayOf(term.start);
  for (let monday = first; monday <= term.end && weeks.length < 20; monday = addDays(monday, 7)) {
    weeks.push({
      monday,
      number: weekNumberAt(term, monday),
      letter: weekLetterAt(term, monday),
      days: Array.from({ length: 5 }, (_, i) => {
        const date = addDays(monday, i);
        const on = days.filter((d) => d.date === date);
        const day = on.find((d) => d.type === "off") ?? on.find((d) => d.type === "bells") ?? on[0];
        return { date, inTerm: date >= term.start && date <= term.end, mark: day?.type ?? null, label: day?.label ?? null };
      }),
    });
  }
  return weeks;
};

/** The Mondays a term's week 1 could be. */
export const weekOneChoices = (term: Term): string[] => {
  if (!isDate(term.start)) return [term.weekOne];
  const monday = mondayOf(term.start);
  const usual = [-14, -7, 0, 7].map((days) => addDays(monday, days));
  return usual.includes(term.weekOne) || weekdayOf(term.weekOne) !== 1 ? usual : [...usual, term.weekOne].sort();
};

export type WeekNow = { term: Term; date: string; number: number; letter: Week; current: boolean; checked: boolean; before: { term: Term; letter: Week } | null };

/** The week it is, or the first week back. Null when there are no terms left. */
export const weekNow = (school: SchoolData, today: string): WeekNow | null => {
  const [year = 0] = supportedYears(school);
  const next = nextSchoolDay({ school: { ...school, days: [] }, timetable: null, yearGroup: year }, today)?.date;
  const term = next ? termAt(school, next) : sortTerms(school.terms).find((t) => t.start > today);
  if (!term) return null;
  const date = next ?? term.start;
  const current = mondayOf(date) === mondayOf(today);
  const earlier = sortTerms(school.terms).filter((t) => t.end < term.start).at(-1);
  return {
    term, date, current,
    number: weekNumberAt(term, date),
    letter: weekLetterAt(term, date),
    checked: Boolean(term.letterChecked),
    before: earlier ? { term: earlier, letter: weekLetterAt(earlier, earlier.end) } : null,
  };
};

const other = (letter: Week): Week => (letter === "A" ? "B" : "A");
/** Settles a term's letters by saying what one of its days is. */
export const settleLetter = (term: Term, date: string, letter: Week): Term => ({
  ...term, weekOneLetter: weekLetterAt(term, date) === letter ? term.weekOneLetter : other(term.weekOneLetter), letterChecked: true,
});

/** A guess at the term after the last one, for an admin to put right. */
export const nextTerm = (terms: Term[], today: string): Term => {
  const last = sortTerms(terms).at(-1);
  const lastNumber = Number(/\d/.exec(last?.name ?? "")?.[0] ?? 4);
  const number = (lastNumber % 4) + 1;
  const from = last ? mondayOf(addDays(last.end, number === 1 ? 45 : 17)) : mondayOf(addDays(today, 7));
  const start = number === 1 ? addDays(from, 1) : from;
  const id = `${start.slice(0, 4)}-${number}`;
  const taken = terms.map((t) => t.id);
  let unique = id;
  for (let n = 2; taken.includes(unique); n++) unique = `${id}-${n}`;
  return { id: unique, name: `Term ${number}`, start, end: addDays(from, 9 * 7 + 4), weekOne: from, weekOneLetter: "A" };
};

// ---- One-off days ------------------------------------------------------------------------------------------------------------------------

/** Every weekday from one date to another, up to a term's worth. */
export const weekdaysBetween = (from: string, to: string): string[] =>
  Array.from({ length: Math.min(100, Math.max(0, daysBetween(from, to) + 1)) }, (_, i) => addDays(from, i)).filter((date) => weekdayOf(date) <= 5);

/** The next day students are at school after today, for "tomorrow finishes early". */
export const nextDayBack = (school: SchoolData, today: string): string | null => {
  const [yearGroup = 0] = supportedYears(school);
  return nextSchoolDay({ school, timetable: null, yearGroup }, addDays(today, 1))?.date ?? null;
};

/** "tomorrow", "on Friday" or "on Mon 3 Aug". */
export const onDay = (date: string, today: string) => {
  const day = relativeDay(date, today);
  return /^T/.test(day) ? day.toLowerCase() : `on ${daysBetween(today, date) < 7 ? day : mediumDate(date)}`;
};

/** The usual bells of the years a day is for, each only once. */
export const usualBells = (school: SchoolData, years: number[]): BellSchedule[] => [
  ...new Set((years.length ? years : supportedYears(school)).flatMap((y) => scheduleFor(school, y) ?? [])),
];

export const daysUsing = (school: SchoolData, scheduleId: string) => school.days.filter((d) => d.type === "bells" && d.scheduleId === scheduleId);
export const sayWho = (years: number[] | null | undefined) => (years?.length ? sayYears(years) : "Everyone");

const canonical = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== null && v !== false).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, canonical(v)]))
      : value;
/** The same school, however it got there. A box ticked and unticked again isn't a change. */
export const sameSchool = (a: SchoolData, b: SchoolData) => {
  const tidy = (school: SchoolData) => JSON.stringify(canonical({ ...school, days: [...school.days].sort((x, y) => x.date.localeCompare(y.date) || JSON.stringify(canonical(x)).localeCompare(JSON.stringify(canonical(y)))) }));
  return a === b || tidy(a) === tidy(b);
};
