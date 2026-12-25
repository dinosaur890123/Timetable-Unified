import { resolveDay, type Context } from "@/lib/timetable/engine";
import { addDays, daysBetween, weekdayOf } from "@/lib/timetable/time";
import type { Subject } from "@/lib/timetable/types";

/**
 * Reads "maths worksheet fri" as Mathematics, "Worksheet", due Friday. Only ever a suggestion: the add box shows what it
 * understood, and any part can be turned back into plain words (`ignore`).
 */

export type Lookup = { date: string; slotId: string; start: number };
export type ParsedTask = {
  title: string;
  subject: Subject | null;
  /** The words that were taken to mean the subject, so it can be put back. */
  subjectText: string | null;
  due: string | null;
  dueSlotId: string | null;
  dueText: string | null;
};
type Part = "subject" | "due";

/** What students call things. Matched against the start of any word in a subject's name. */
const NICKNAMES: Record<string, string[]> = {
  mathematics: ["maths", "math", "mathematics"],
  english: ["english", "eng"],
  science: ["science", "sci"],
  physics: ["physics", "phys"],
  chemistry: ["chemistry", "chem"],
  biology: ["biology", "bio"],
  geography: ["geography", "geo"],
  history: ["history", "hist"],
  "visual arts": ["art", "arts", "visual arts"],
  music: ["music"],
  drama: ["drama"],
  pdhpe: ["pdhpe", "pe", "pdh", "health"],
  design: ["dt", "d&t", "design"],
  textiles: ["textiles", "tex"],
  commerce: ["commerce", "comm"],
  computing: ["computing", "ist", "comp"],
  french: ["french"],
  japanese: ["japanese", "jap"],
  chinese: ["chinese", "mandarin"],
  latin: ["latin"],
  german: ["german"],
  economics: ["economics", "eco"],
  legal: ["legal", "legal studies"],
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const WEEKDAY = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 } as const;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY_WORD = "mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?";
const MONTH_WORD = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

/** Every name a subject answers to, longest first. */
export const namesFor = (subject: Subject): string[] => {
  const name = subject.name.toLowerCase();
  const nicknames = Object.entries(NICKNAMES).filter(([key]) => name.includes(key)).flatMap(([, words]) => words);
  const own = [name, subject.short.toLowerCase(), name.replace(/\s*&\s*/g, " and "), name.split(/[\s&]+/)[0]];
  return [...new Set([...own, ...nicknames])].filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
};

/** The next time this subject is on, from now, not counting a class that's already started. */
export const nextLessonOf = (context: Context, subjectId: string, from: { date: string; minutes: number }, limit = 60): Lookup | null => {
  for (let i = 0; i <= limit; i++) {
    const date = addDays(from.date, i);
    const slot = resolveDay(context, date).slots.find((s) => s.lesson?.subjectId === subjectId && (i > 0 || s.start > from.minutes));
    if (slot) return { date, slotId: slot.id, start: slot.start };
  }
  return null;
};

const lessonOn = (context: Context, subjectId: string, date: string) => resolveDay(context, date).slots.find((s) => s.lesson?.subjectId === subjectId) ?? null;

type Found = { text: string; at: number; date: string; slotId?: string };

const findDate = (text: string, today: { date: string; minutes: number }, context: Context, subject: Subject | null): Found | null => {
  const lead = "(?:(?:due|for|by|on|due on|due by)\\s+)?";
  const find = (pattern: string) => new RegExp(`(?:^|\\s)(${lead}(?:${pattern}))(?=$|[\\s,.])`, "i").exec(text);
  const hit = (match: RegExpExecArray, date: string, slotId?: string): Found => ({ text: match[1], at: match.index + match[0].length - match[1].length, date, slotId });

  if (subject) {
    const names = namesFor(subject).map(escape).join("|");
    const match = find(`next (?:lesson|class|period|time|${names})`);
    const next = match && nextLessonOf(context, subject.id, today);
    if (match && next) return hit(match, next.date, next.slotId);
  }
  let match = find("today|tonight|tod");
  if (match) return hit(match, today.date);
  match = find("tomorrow|tmrw|tmr|tom");
  if (match) return hit(match, addDays(today.date, 1));
  match = find("in (\\d{1,2}) days?");
  if (match) return hit(match, addDays(today.date, Number(match[2])));
  match = find("in (?:a|1|one) week");
  if (match) return hit(match, addDays(today.date, 7));
  match = find("next week");
  if (match) return hit(match, addDays(today.date, 8 - weekdayOf(today.date)));
  match = find(`((?:next|this)\\s+)?(${DAY_WORD})`);
  if (match) {
    const weekday = WEEKDAY[match[3].slice(0, 3).toLowerCase() as keyof typeof WEEKDAY];
    // "Fri" is the coming one. "Next Fri" is the one in next week.
    const next = match[2]?.trim().toLowerCase() === "next";
    const ahead = (weekday - weekdayOf(today.date) + 7) % 7 || 7;
    const date = next ? addDays(today.date, 7 - weekdayOf(today.date) + weekday) : addDays(today.date, ahead);
    return hit(match, date);
  }
  const written = (day: number, month: number, year?: number) => {
    const y = Number(today.date.slice(0, 4));
    const key = (n: number) => `${n}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const real = (k: string) => { const d = new Date(`${k}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === k; };
    if (year) return real(key(year < 100 ? 2000 + year : year)) ? key(year < 100 ? 2000 + year : year) : null;
    if (!real(key(y))) return null;
    // A date that's well past is next year's, like "3 feb" typed in December.
    return daysBetween(key(y), today.date) > 30 ? key(y + 1) : key(y);
  };
  match = find(`(?:(?:${DAY_WORD})\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+(${MONTH_WORD})(?:\\s+(\\d{4}))?`);
  if (match) {
    const date = written(Number(match[2]), MONTHS.indexOf(match[3].slice(0, 3).toLowerCase()) + 1, Number(match[4]) || undefined);
    if (date) return hit(match, date);
  }
  match = find("(\\d{1,2})/(\\d{1,2})(?:/(\\d{2}|\\d{4}))?");
  if (match && Number(match[3]) <= 12) {
    const date = written(Number(match[2]), Number(match[3]), Number(match[4]) || undefined);
    if (date) return hit(match, date);
  }
  return null;
};

const cut = (text: string, at: number, length: number) => `${text.slice(0, at)} ${text.slice(at + length)}`;

export const parseTask = (input: string, context: Context, now: { date: string; minutes: number }, ignore: Part[] = []): ParsedTask => {
  let rest = input.replace(/\s+/g, " ").trim();
  const subjects = context.timetable?.subjects ?? [];

  let subject: Subject | null = null;
  let subjectText: string | null = null;
  let subjectAt = -1;
  if (!ignore.includes("subject")) {
    // The first subject mentioned wins, and the longest name for it.
    for (const candidate of subjects) {
      for (const name of namesFor(candidate)) {
        const match = new RegExp(`(?:^|\\s)((?:for\\s+)?${escape(name)})(?=$|[\\s,.:])`, "i").exec(rest);
        if (!match) continue;
        const at = match.index + match[0].length - match[1].length;
        if (!subject || at < subjectAt || (at === subjectAt && match[1].length > (subjectText?.length ?? 0))) {
          subject = candidate;
          subjectText = match[1];
          subjectAt = at;
        }
      }
    }
  }

  const found = ignore.includes("due") ? null : findDate(rest, now, context, subject);
  if (found) {
    rest = cut(rest, found.at, found.text.length);
    if (subject && subjectText && subjectAt >= found.at) subjectAt = subjectAt >= found.at + found.text.length ? rest.toLowerCase().indexOf(subjectText.toLowerCase()) : -1;
  }
  if (subject && subjectText && subjectAt >= 0) {
    // "English essay" becomes "Essay". In the middle of a sentence the word is doing some work, so it stays.
    const before = rest.slice(0, subjectAt).trim();
    const after = rest.slice(subjectAt + subjectText.length).trim();
    if (!before || !after || /^for\s/i.test(subjectText)) rest = cut(rest, subjectAt, subjectText.length);
  }
  rest = rest.replace(/\s+/g, " ").replace(/^[\s,.:-]+|[\s,:-]+$/g, "").replace(/\s+(?:due|for|by|on)$/i, "").trim();
  const title = rest || (subject ? `${subject.name} homework` : "");

  const slotId = found && subject ? (found.slotId ?? lessonOn(context, subject.id, found.date)?.id ?? null) : null;
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    subject,
    subjectText,
    due: found?.date ?? null,
    dueSlotId: slotId,
    dueText: found?.text ?? null,
  };
};
