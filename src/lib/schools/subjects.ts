import { editDistance, subjectName } from "@/server/import/names"; // pure, so the browser can use it too

/**
 * The subjects a school runs. Portals print them every which way ("Design & Technology (200h) Yr9", "COMPUTER TECH"), and this is
 * how each gets one neat name, wherever it was read or typed. A subject that isn't listed is still fine: it keeps the name it had.
 */
export type SchoolSubject = {
  /** As it's shown. Its id comes from this, so changing one splits it from what students have already saved. */
  name: string;
  /** Other names for it. Spacing, capitals, "&", "tech" and "maths" are already allowed for. */
  also?: string[];
  /** What a class code starts with: "MA" for "Ma 3" or "9MAT3". One shared by two subjects in a year is never guessed at. */
  codes?: string[];
  /** The year groups where everyone has it. Offered first when typing a week in. */
  everyone?: number[];
  /** What the portal calls a whole faculty, when that means this subject in the years everyone has it. */
  faculty?: string;
  /** The year groups where some people choose it. With neither this nor `everyone`, it's recognised and never suggested. */
  chosen?: number[];
  /** The colour (Subject.colour) closest to the portal's. Left out when we haven't seen it. */
  colour?: number;
};

const WORDS: Record<string, string> = { tech: "technology", technologies: "technology", maths: "mathematics", math: "mathematics", computer: "computing", adv: "advanced", ext: "extension", photographic: "photography", activities: "activity", sport: "sports" };
const IGNORED = new Set(["and", "the", "of", "elective"]);

const wordsOf = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word && !IGNORED.has(word))
    .map((word) => WORDS[word] ?? word);

/** Only long words can be a letter or two out. "Wood" and "Food" are different subjects, "Mathernatics" isn't. */
const close = (one: string, other: string) => {
  const [a, b] = [one, other].map((word) => word.replace(/rn/g, "m").replace(/vv/g, "w")); // which look the same on a screen
  const length = Math.min(one.length, other.length);
  return one === other || (length >= 6 && editDistance(a, b, 2) <= (length >= 9 ? 2 : 1));
};

/** "Ma 3", "9MAT3", "10 En 2b" and "Science 4" are classes: the part before the number, or null when there isn't one. */
const beforeNumber = (name: string): string | null => /^(?:(?:[789]|1[0-2])[\s._-]*)?(\p{L}[\p{L}&\s,/().-]*?)[\s._-]*\d{1,2}[a-z]?$/iu.exec(name.trim())?.[1] ?? null;

/** Whether a name looks like a class code and not a name: a few letters and a number. */
export const looksLikeCode = (name: string) => /^[\p{L}&]{1,5}$/u.test(beforeNumber(name) ?? "");

/** The school's own subject that a name means, or null when it isn't one of them. */
export const recognise = (name: string, subjects: readonly SchoolSubject[], yearGroup: number): SchoolSubject | null => {
  const words = wordsOf(name);
  if (!words.length) return null;
  const mine = (subject: SchoolSubject) => subject.everyone?.includes(yearGroup) ?? false;
  const runs = (subject: SchoolSubject) => mine(subject) || (subject.chosen?.includes(yearGroup) ?? false);
  const matching = (words: string[], same: (a: string, b: string) => boolean) =>
    subjects.filter((subject) => {
      const faculty = subject.faculty?.toLowerCase();
      // "HSIE" is geography in one year and history in another, and could be either where everyone has both. "HSIE Geography" is
      // geography in any.
      if (faculty && words.length === 1 && words[0] === faculty) return mine(subject) && subjects.filter((other) => other.faculty === subject.faculty && mine(other)).length === 1;
      const rest = faculty && words[0] === faculty ? words.slice(1) : words;
      return [subject.name, ...(subject.also ?? [])].some((known) => {
        const wanted = wordsOf(known);
        return wanted.length === rest.length && wanted.every((word, i) => same(word, rest[i]));
      });
    });
  const same = (a: string, b: string) => a === b;
  const exact = matching(words, same);
  const running = exact.find(runs);
  if (running) return running;

  // Not a subject as it stands, so perhaps it's one class of a subject.
  const base = beforeNumber(name);
  const start = (base ?? name).replace(/[^\p{L}&]/gu, "").toUpperCase();
  const coded = subjects.filter((subject) => runs(subject) && subject.codes?.includes(start));
  if (coded.length === 1) return coded[0];
  const baseWords = base ? wordsOf(base) : [];
  const classOf = baseWords.length ? matching(baseWords, same) : [];
  if (classOf.length) return classOf.find(runs) ?? classOf[0];

  if (exact.length) return exact[0];
  for (const tried of [words, baseWords]) {
    const near = tried.length ? matching(tried, close) : [];
    if (near.length === 1) return near[0];
  }
  return null;
};

const ELECTIVE = "Elective ";
export type NeatName = {
  name: string;
  /** It might be the elective or the one everyone has: the picture as a whole decides. */
  unsure?: true;
};

/**
 * The neat name for a printed one. Some subjects are both compulsory and an elective in the same year, and a student can have the
 * two at once, so the elective says so. The compulsory course is 100 hours, so 200 has to be the elective.
 */
export const neatName = (printed: string, subjects: readonly SchoolSubject[], yearGroup: number): NeatName => {
  const tidy = subjectName(printed);
  const found = recognise(tidy, subjects, yearGroup);
  if (!found) return { name: tidy };
  // Geography's elective isn't suggested, but it's still told apart if it turns up.
  if (!found.faculty || yearGroup < 9 || !found.everyone?.includes(yearGroup)) return { name: found.name };
  const hours = Number(/(\d{2,3})\s*-?\s*(?:h|hr|hrs|hour|hours)\b/i.exec(printed)?.[1] ?? 0);
  if (/\belective\b/i.test(printed) || hours >= 200) return { name: ELECTIVE + found.name };
  return hours ? { name: ELECTIVE + found.name, unsure: true } : { name: found.name };
};

/** What the elective would be called if it turned out to be the one everyone has. */
export const withoutElective = (name: string) => (name.startsWith(ELECTIVE) ? name.slice(ELECTIVE.length) : name);

/** Names to offer someone typing a week in: what everyone in their year has, then the electives. */
export const offered = (subjects: readonly SchoolSubject[], yearGroup: number): { everyone: string[]; electives: string[] } => {
  const has = (subject: SchoolSubject) => subject.everyone?.includes(yearGroup) ?? false;
  return {
    everyone: subjects.filter(has).map((subject) => subject.name),
    electives: subjects.filter((subject) => subject.chosen?.includes(yearGroup)).map((subject) => (has(subject) ? ELECTIVE : "") + subject.name).sort((a, b) => a.localeCompare(b)),
  };
};
