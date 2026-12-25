import type { Lesson, Subject, Timetable } from "./types";

/** A made-up Year 9 timetable, for tests and development. The people in it don't exist. */

const subjects: Subject[] = [
  { id: "english", name: "English", short: "ENG", colour: 1 },
  { id: "mathematics", name: "Mathematics", short: "MAT", colour: 0 },
  { id: "science", name: "Science", short: "SCI", colour: 6 },
  { id: "design-technology", name: "Design & Technology", short: "D&T", colour: 9 },
  { id: "textiles-technology", name: "Textiles Technology", short: "TEX", colour: 10 },
  { id: "pdhpe", name: "PDHPE", short: "PDH", colour: 4 },
  { id: "visual-arts", name: "Visual Arts", short: "ART", colour: 11 },
  { id: "geography", name: "Geography", short: "GEO", colour: 3 },
  { id: "sport", name: "Sport", short: "SPO", colour: 8 },
  { id: "assembly", name: "Assembly", short: "ASM", colour: 7 },
  { id: "hive", name: "Hive", short: "HIVE", colour: 2 },
];

const people: Record<string, [string | null, string | null]> = {
  english: ["M Ashby", "207"],
  mathematics: ["T Quill", "204"],
  science: ["R Fenwick", "217"],
  "design-technology": ["L Marlowe", "108"],
  "textiles-technology": ["L Marlowe", "220"],
  pdhpe: ["D Okafor", "113"],
  "visual-arts": ["S Larkin", "101"],
  geography: ["P Venn", "106"],
  sport: ["K Rowe", "105"],
  assembly: [null, null],
  hive: [null, null],
};

const SLOTS = ["1", "2", "3", "4", "HR", "5"];
const WEEK_B = [
  ["english", "mathematics", "science", "visual-arts", "hive", "textiles-technology"],
  ["design-technology", "pdhpe", "mathematics", "science", "hive", "geography"],
  ["english", "design-technology", "pdhpe", "mathematics", "hive", "visual-arts"],
  ["science", "english", "textiles-technology", "geography", "sport", "sport"],
  ["textiles-technology", "assembly", "science", "english", "hive", "mathematics"],
];
const WEEK_A = [
  ["science", "english", "geography", "mathematics", "hive", "design-technology"],
  ["mathematics", "visual-arts", "english", "textiles-technology", "hive", "science"],
  ["pdhpe", "science", "mathematics", "english", "hive", "geography"],
  ["design-technology", "mathematics", "visual-arts", "science", "sport", "sport"],
  ["english", "assembly", "textiles-technology", "pdhpe", "hive", "science"],
];

const lessonsFor = (week: "A" | "B", days: string[][]): Lesson[] =>
  days.flatMap((day, d) =>
    day.map((subjectId, i) => ({
      week,
      weekday: d + 1,
      slotId: SLOTS[i],
      subjectId,
      teacher: people[subjectId][0],
      room: people[subjectId][1],
    })),
  );

export const sampleTimetable = (schoolYear = 2026): Timetable => ({
  yearGroup: 9,
  schoolYear,
  subjects,
  lessons: [...lessonsFor("A", WEEK_A), ...lessonsFor("B", WEEK_B)],
});
