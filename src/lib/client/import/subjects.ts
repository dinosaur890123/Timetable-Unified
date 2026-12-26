import { DEFAULT_SCHOOL, schoolForHost } from "@/lib/schools";
import { neatName, offered, recognise, type SchoolSubject } from "@/lib/schools/subjects";
import type { Subject } from "@/lib/timetable/types";

/** Finding a subject from a few letters, and the ones worth offering before anything's been typed. */

/** What the student's school teaches. Everyone on an address is at the school it belongs to. */
export const schoolSubjects = (): readonly SchoolSubject[] => (typeof window === "undefined" ? DEFAULT_SCHOOL : schoolForHost(window.location.host)).subjects;

/** What the school calls the subject someone means, and the colour it's usually seen in. Null when it isn't one of the school's. */
export const schoolName = (typed: string, yearGroup: number, subjects = schoolSubjects()): { name: string; colour?: number } | null => {
  const found = recognise(typed, subjects, yearGroup);
  return found && { name: neatName(typed, subjects, yearGroup).name, colour: found.colour };
};

/** Colours that belong to what everyone in the year has, so an elective added first doesn't take one. */
export const keptColours = (yearGroup: number, subjects = schoolSubjects()): number[] =>
  subjects.flatMap(({ everyone, colour }) => (colour !== undefined && everyone?.includes(yearGroup) ? [colour] : []));

/** For a year group the school's list says nothing about. */
const USUAL = ["English", "Mathematics", "Science", "PDHPE", "Geography", "History", "Sport", "Assembly"];
/** Offered once someone starts typing, after the school's own. */
const OTHERS = [
  "Ancient History", "Chinese", "Commerce", "Computing Technology", "Dance", "Design & Technology", "Drama", "Food Technology", "French", "German", "Graphics Technology", "Industrial Technology",
  "Italian", "iSTEM", "Japanese", "Korean", "Latin", "Library", "Modern History", "Music", "PASS", "Philosophy", "Photography & Digital Media", "Spanish", "SRE", "Study", "Textiles Technology", "Visual Arts", "Visual Design",
];
const SHORT: Record<string, string> = { pe: "PDHPE", geo: "Geography", hist: "History", photo: "Photography & Digital Media", tech: "Design & Technology" };

/** What everyone in a year has, and what they choose from. Most of a week can be filled in without typing a name. */
export const offersFor = (yearGroup: number, subjects = schoolSubjects()): { everyone: string[]; electives: string[] } => {
  const offers = offered(subjects, yearGroup);
  return offers.everyone.length ? offers : { everyone: USUAL, electives: [] };
};

/** How many electives most people have. Once they're all in, there's no need to keep offering more. */
export const electivesEach = (yearGroup: number) => (yearGroup <= 8 ? 2 : yearGroup <= 10 ? 3 : 7);

/** The order a report would have them in: what everyone takes, then electives, then anything else. */
export const inSchoolOrder = <T extends { name: string }>(items: readonly T[], yearGroup: number, subjects = schoolSubjects()): T[] => {
  const { everyone, electives } = offersFor(yearGroup, subjects);
  // Sport, assembly and roll call aren't really subjects, so they go last.
  const late = new Set(["Sport", "Assembly", "SRE", "Hive"]);
  const rank = ({ name }: T) => {
    if (late.has(name)) return 1000;
    const at = everyone.indexOf(name);
    return at >= 0 ? at : electives.includes(name) ? 100 : 500;
  };
  return [...items].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
};

export type SubjectOption = { name: string; subject: Subject | null };

/** How well a name fits what's typed: 0 is best, null is not at all. "des tech" finds Design & Technology. */
const fit = (name: string, typed: string): number | null => {
  const [n, t] = [name.toLowerCase(), typed.toLowerCase()];
  if (n === t) return 0;
  if (SHORT[t] === name) return 1;
  if (n.startsWith(t)) return 2;
  const words = n.split(/[^\p{L}\p{N}]+/u);
  const parts = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  let from = 0;
  const all = parts.length > 0 && parts.every((part) => {
    const at = words.findIndex((word, i) => i >= from && word.startsWith(part));
    from = at + 1;
    return at >= 0;
  });
  return all ? 3 : null;
};

/** Their own subjects first, then the usual ones. The last option is always exactly what they typed, so nothing's out of reach. */
export const matchSubjects = (typed: string, subjects: Subject[], yearGroup: number, limit = 8): SubjectOption[] => {
  const text = typed.replace(/\s+/g, " ").trim();
  const { everyone, electives } = offersFor(yearGroup);
  const mine = [...subjects].sort((a, b) => a.name.localeCompare(b.name));
  const have = new Set(subjects.map((s) => s.name.toLowerCase()));
  const others = (names: string[]) => names.filter((name) => !have.has(name.toLowerCase()));
  if (!text) return [...mine.map((subject) => ({ name: subject.name, subject })), ...others(everyone).map((name) => ({ name, subject: null }))];
  // "textiles" and "computer tech" are what people call things, whatever they're called on the timetable.
  const meant = schoolName(text, yearGroup)?.name;
  const rank = (options: SubjectOption[]) =>
    options.flatMap((o) => { const score = o.name === meant ? 0 : fit(o.name, text); return score === null ? [] : [{ o, score }]; }).sort((a, b) => a.score - b.score).map(({ o }) => o);
  const found = [...rank(mine.map((subject) => ({ name: subject.name, subject }))), ...rank(others([...new Set([...everyone, ...electives, ...OTHERS])]).map((name) => ({ name, subject: null })))].slice(0, limit);
  return found.some((o) => o.name.toLowerCase() === text.toLowerCase()) ? found : [...found, { name: text[0].toUpperCase() + text.slice(1), subject: null }];
};
