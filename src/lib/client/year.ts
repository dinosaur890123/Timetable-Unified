import type { Bundle, ProfilePatch } from "@/lib/api/contract";
import { scheduleFor, schoolYearFor, supportedYears } from "@/lib/timetable/engine";

/** Moving up a year. The app never does it by itself, because some students repeat one or change school. */

type Known = Pick<Bundle, "user" | "school" | "timetable">;

/**
 * The year to ask about, such as 10 for someone who was in Year 9. Once for each school year, from the day after the last one ends, and
 * only when that year can use Synchron. Null when there's nothing to ask.
 */
export const yearToAsk = ({ user, school }: Known, today: string): { next: number; schoolYear: number } | null => {
  const schoolYear = schoolYearFor(school, today);
  if (user.yearGroup === null || user.yearGroup >= 12 || (user.prefs.yearCheckedFor ?? 0) >= schoolYear) return null;
  const next = user.yearGroup + 1;
  return supportedYears(school).includes(next) ? { next, schoolYear } : null;
};

/**
 * What to save when someone says which year they're in. Remembering the school year means they aren't asked again, but it's only an answer
 * if there was a choice: with one year open, somebody who's really in the next one has to be asked when that opens.
 */
export const yearPatch = (school: Known["school"], yearGroup: number, today: string): ProfilePatch => ({
  yearGroup,
  ...(supportedYears(school).length > 1 && { prefs: { yearCheckedFor: schoolYearFor(school, today) } }),
});

/** Classes in periods another year's day doesn't have. They'd be kept, but there'd be nowhere to show them. */
export const classesWithoutPeriod = ({ school, timetable }: Known, yearGroup: number, today: string): number => {
  const slots = scheduleFor(school, yearGroup)?.slots;
  if (!slots || timetable?.schoolYear !== schoolYearFor(school, today)) return 0;
  return timetable.lessons.filter((lesson) => !slots.some((slot) => slot.id === lesson.slotId)).length;
};
