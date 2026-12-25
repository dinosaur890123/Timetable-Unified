import type { Subject } from "@/lib/timetable/types";

/** Finding a subject from a few letters, and the ones worth offering before anything's been typed. */

/** What nearly everyone in the junior years has, so most of a week can be filled in without typing a name. */
export const USUAL = ["English", "Mathematics", "Science", "PDHPE", "Geography", "History", "Sport", "Assembly"];
/** Offered once someone starts typing. Spelled the way schools print them, so a screenshot later finds the same subject. */
const ELECTIVES = [
  "Ancient History", "Chinese", "Commerce", "Computing Technology", "Dance", "Design & Technology", "Drama", "Elective Geography", "Elective History", "Food Technology", "French", "German",
  "Graphics Technology", "Industrial Technology", "Italian", "iSTEM", "Japanese", "Korean", "Latin", "Library", "Modern History", "Music", "PASS", "Philosophy", "Photography", "Spanish",
  "Study", "Textiles Technology", "Visual Arts", "Visual Design",
];
const SHORT: Record<string, string> = { maths: "Mathematics", math: "Mathematics", pe: "PDHPE", geo: "Geography", art: "Visual Arts", tech: "Design & Technology", "d&t": "Design & Technology", dt: "Design & Technology", hist: "History" };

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
export const matchSubjects = (typed: string, subjects: Subject[], limit = 8): SubjectOption[] => {
  const text = typed.replace(/\s+/g, " ").trim();
  const mine = [...subjects].sort((a, b) => a.name.localeCompare(b.name));
  const have = new Set(subjects.map((s) => s.name.toLowerCase()));
  const others = (names: string[]) => names.filter((name) => !have.has(name.toLowerCase()));
  if (!text) return [...mine.map((subject) => ({ name: subject.name, subject })), ...others(USUAL).map((name) => ({ name, subject: null }))];
  const rank = (options: SubjectOption[]) =>
    options.flatMap((o) => { const score = fit(o.name, text); return score === null ? [] : [{ o, score }]; }).sort((a, b) => a.score - b.score).map(({ o }) => o);
  const found = [...rank(mine.map((subject) => ({ name: subject.name, subject }))), ...rank(others([...USUAL, ...ELECTIVES]).map((name) => ({ name, subject: null })))].slice(0, limit);
  return found.some((o) => o.name.toLowerCase() === text.toLowerCase()) ? found : [...found, { name: text[0].toUpperCase() + text.slice(1), subject: null }];
};
