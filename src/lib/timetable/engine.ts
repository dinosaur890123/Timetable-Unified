import { addDays, daysBetween, mondayOf, toMinutes, weekdayOf } from "./time";
import type { BellSchedule, CalendarDay, Lesson, SchoolData, SlotKind, Subject, Term, Timetable, Week } from "./types";

/** Works out what a student's day looks like. Pure functions: no clock, no network, no React. */

export type DaySlot = {
  id: string;
  label: string;
  kind: SlotKind;
  start: number;
  end: number;
  lesson: Lesson | null;
  subject: Subject | null;
};

export type SchoolDay = {
  date: string;
  weekday: number;
  /** `school`, or why there isn't any. `unknown` is a date past the last term we have. */
  status: "school" | "weekend" | "off" | "holidays" | "unknown";
  week: Week | null;
  term: Term | null;
  weekNumber: number | null;
  /** What the calendar says about the day, such as "Sport carnival". */
  label: string | null;
  /** Bells aren't the usual ones. */
  altered: boolean;
  /** The student has nothing saved for this week letter, so an empty slot doesn't mean a free period. */
  missingWeek: boolean;
  slots: DaySlot[];
};

export type Context = {
  school: SchoolData;
  timetable: Timetable | null;
  yearGroup: number;
  /** Set when a student has told us their weeks run the other way round. */
  flipWeeks?: boolean;
};

const other = (week: Week): Week => (week === "A" ? "B" : "A");
const applies = (day: CalendarDay, yearGroup: number) => !day.yearGroups?.length || day.yearGroups.includes(yearGroup);

export const termAt = (school: SchoolData, date: string) => school.terms.find((t) => date >= t.start && date <= t.end) ?? null;

export const weekNumberAt = (term: Term, date: string) => Math.floor(daysBetween(term.weekOne, mondayOf(date)) / 7) + 1;

export const weekLetterAt = (term: Term, date: string, flip = false): Week => {
  const odd = (weekNumberAt(term, date) - 1) % 2 !== 0;
  const letter = odd ? other(term.weekOneLetter) : term.weekOneLetter;
  return flip ? other(letter) : letter;
};

export const scheduleFor = (school: SchoolData, yearGroup: number): BellSchedule | null =>
  school.schedules.find((s) => s.yearGroups.includes(yearGroup)) ?? null;

/** The year groups we have bells for, which are the only ones that can sign up for now. */
export const supportedYears = (school: SchoolData) => [...new Set(school.schedules.flatMap((s) => s.yearGroups))].sort((a, b) => a - b);

/** A schedule filled in with one day of the student's cycle. */
export const fillSlots = (schedule: BellSchedule, timetable: Timetable | null, week: Week, weekday: number): DaySlot[] => {
  const lessons = new Map(
    (timetable?.lessons ?? []).filter((l) => l.week === week && l.weekday === weekday).map((l) => [l.slotId, l]),
  );
  const subjects = new Map((timetable?.subjects ?? []).map((s) => [s.id, s]));
  return schedule.slots
    .filter((slot) => !slot.optional || lessons.has(slot.id))
    .map((slot) => {
      const lesson = lessons.get(slot.id) ?? null;
      return {
        id: slot.id,
        label: slot.label,
        kind: slot.kind,
        start: toMinutes(slot.start),
        end: toMinutes(slot.end),
        lesson,
        subject: lesson ? (subjects.get(lesson.subjectId) ?? null) : null,
      };
    });
};

export const hasWeek = (timetable: Timetable | null, week: Week) => Boolean(timetable?.lessons.some((l) => l.week === week));

export const resolveDay = (context: Context, date: string): SchoolDay => {
  const { school, yearGroup, flipWeeks } = context;
  const weekday = weekdayOf(date);
  const term = termAt(school, date);
  const notes = school.days.filter((d) => d.date === date && applies(d, yearGroup));
  const off = notes.find((d) => d.type === "off");
  const special = notes.find((d) => d.type === "bells");
  const label = (off ?? special ?? notes[0])?.label ?? null;
  const empty = { date, weekday, term, label, altered: false, missingWeek: false, slots: [] as DaySlot[], week: null, weekNumber: null };

  if (weekday > 5) return { ...empty, status: "weekend" };
  if (!term) {
    if (off) return { ...empty, status: "off" };
    const last = school.terms.reduce((latest, t) => (t.end > latest ? t.end : latest), "");
    return { ...empty, status: date > last ? "unknown" : "holidays" };
  }
  const week = weekLetterAt(term, date, flipWeeks);
  const weekNumber = weekNumberAt(term, date);
  if (off) return { ...empty, week, weekNumber, status: "off" };

  // A timetable from another year says nothing about this one.
  const timetable = context.timetable?.schoolYear === Number(date.slice(0, 4)) ? context.timetable : null;
  const schedule = school.schedules.find((s) => s.id === special?.scheduleId) ?? scheduleFor(school, yearGroup);
  return {
    ...empty,
    status: "school",
    week,
    weekNumber,
    altered: Boolean(special),
    missingWeek: !hasWeek(timetable, week),
    slots: schedule ? fillSlots(schedule, timetable, week, weekday) : [],
  };
};

/** The next day with school on it, starting from `date` itself. Null when it isn't within `limit` days. */
export const nextSchoolDay = (context: Context, date: string, limit = 120): SchoolDay | null => {
  for (let i = 0; i <= limit; i++) {
    const day = resolveDay(context, addDays(date, i));
    if (day.status === "school") return day;
  }
  return null;
};

export type Moment = {
  /** `gap` is the few minutes between classes, when there's nowhere to be but the next room. */
  phase: "none" | "before" | "class" | "home" | "break" | "gap" | "after";
  current: DaySlot | null;
  /** The next slot of any kind, and the next one that's a lesson. */
  next: DaySlot | null;
  nextLesson: DaySlot | null;
  /** When what's happening now ends. Null before nothing in particular. */
  until: number | null;
  /** 0 to 1 through the current slot or gap. */
  progress: number;
};

/** Where a day is up to. Slot edges belong to what's starting, so 9:55 exactly is no longer period 1. */
export const momentAt = (slots: DaySlot[], minutes: number): Moment => {
  const nothing: Moment = { phase: "none", current: null, next: null, nextLesson: null, until: null, progress: 0 };
  if (!slots.length) return nothing;
  const next = slots.find((s) => s.start > minutes) ?? null;
  const nextLesson = slots.find((s) => s.start > minutes && s.lesson) ?? null;
  if (minutes < slots[0].start) return { ...nothing, phase: "before", next, nextLesson, until: slots[0].start };
  const current = slots.find((s) => minutes >= s.start && minutes < s.end) ?? null;
  if (current) {
    return {
      phase: current.kind,
      current,
      next,
      nextLesson,
      until: current.end,
      progress: (minutes - current.start) / (current.end - current.start),
    };
  }
  if (!next) return { ...nothing, phase: "after", progress: 1 };
  const previous = slots.findLast((s) => s.end <= minutes);
  const from = previous?.end ?? minutes;
  return { phase: "gap", current: null, next, nextLesson, until: next.start, progress: next.start > from ? (minutes - from) / (next.start - from) : 0 };
};

/** Puts a checked import into the timetable, replacing only the week it covers. */
export const mergeWeek = (
  existing: Timetable | null,
  week: Week,
  draft: { subjects: Subject[]; lessons: Omit<Lesson, "week">[] },
  { yearGroup, schoolYear }: { yearGroup: number; schoolYear: number },
): Timetable => {
  const keep = existing && existing.schoolYear === schoolYear && existing.yearGroup === yearGroup ? existing : null;
  const lessons = [...(keep?.lessons.filter((l) => l.week !== week) ?? []), ...draft.lessons.map((l) => ({ ...l, week }))];
  // What a student has already named and coloured wins over what the screenshot said.
  const subjects = new Map([...draft.subjects, ...(keep?.subjects ?? [])].map((s) => [s.id, s]));
  return { yearGroup, schoolYear, lessons, subjects: [...subjects.values()].filter((s) => lessons.some((l) => l.subjectId === s.id)) };
};

/** The year a timetable added today is for. Over summer that's already next year. */
export const schoolYearFor = (school: SchoolData, date: string): number => {
  const next = school.terms.filter((t) => t.end >= date).sort((a, b) => a.start.localeCompare(b.start))[0];
  return Number((next?.start ?? date).slice(0, 4));
};

/**
 * Takes this school year's timetable along when a student changes year group, so neither week is lost. Classes in a period the new year
 * doesn't have stay in it, out of sight. One from an earlier year is left as the record it is.
 */
export const moveToYear = (timetable: Timetable | null, yearGroup: number, schoolYear: number): Timetable | null =>
  timetable && timetable.schoolYear >= schoolYear && timetable.yearGroup !== yearGroup ? { ...timetable, yearGroup } : timetable;
