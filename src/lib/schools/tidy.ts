import { shortCode, subjectId } from "@/server/import/names"; // pure
import type { Subject, Timetable } from "@/lib/timetable/types";
import { looksLikeCode, neatName, recognise, type SchoolSubject } from "./subjects";

export type Tidied = { timetable: Timetable; /** Old subject ids and what they became, for whatever else points at them. */ moved: Map<string, string> };

/**
 * Puts right timetables saved before we knew what "Ma 3" meant. Only names that look like class codes are touched, because anything else
 * could be what the student chose to call it. Null when there's nothing to do.
 */
export const tidyTimetable = (timetable: Timetable, catalogue: readonly SchoolSubject[]): Tidied | null => {
  const moved = new Map<string, string>();
  const kept: Subject[] = timetable.subjects.filter(({ name }) => !(looksLikeCode(name) && recognise(name, catalogue, timetable.yearGroup)));
  if (kept.length === timetable.subjects.length) return null;
  for (const subject of timetable.subjects) {
    if (kept.includes(subject)) continue;
    const { name } = neatName(subject.name, catalogue, timetable.yearGroup);
    const id = subjectId(name);
    if (id !== subject.id) moved.set(subject.id, id);
    // They may have the subject already, from the other week. Then it keeps the name and colour it has there.
    if (!kept.some((other) => other.id === id)) kept.push({ ...subject, id, name, short: shortCode(name, new Set(kept.map((other) => other.short))) });
  }
  return { timetable: { ...timetable, subjects: kept, lessons: timetable.lessons.map((lesson) => ({ ...lesson, subjectId: moved.get(lesson.subjectId) ?? lesson.subjectId })) }, moved };
};
