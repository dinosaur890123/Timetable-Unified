import { toMinutes } from "@/lib/timetable/time";
import { importDraftSchema, type BellSchedule, type BellSlot, type ImportDraft, type ImportIssue, type Lesson, type Subject, type Week } from "@/lib/timetable/types";
import { looksLikeCode, neatName, recognise, withoutElective, type SchoolSubject } from "@/lib/schools/subjects";
import { assignColours } from "./colours";
import { editDistance, plain, roomName, shortCode, subjectId, teacherName, yearsIn } from "./names";
import { DAYS, type Cell, type CellColour, type Reading } from "./reading";

/**
 * Turns what the model copied out of a picture into a draft the student can check. No guessing: everything here is worked
 * out the same way every time, and anything doubtful becomes an issue for the student to look at.
 *
 * It takes several readings of the same picture at different sizes. A model that misreads something does it the same way
 * each time at one size, but rarely at another, so where the readings differ is where a mistake is likely to be. The
 * answer most of them gave is used, and the student is asked to check it.
 */

/** One look at the picture. A look in shades of grey can't be asked about colours. */
export type Look = { sheet: Sheet; colour: boolean };

export type Options = {
  schedule: BellSchedule;
  yearGroup: number;
  /** What the student said this week is, if they did. */
  week: Week | null;
  /** Subjects already in their timetable, so the other week comes out with the same names and colours. */
  known?: Subject[];
  /** What the school teaches. Anything else keeps the name that was printed. */
  catalogue?: readonly SchoolSubject[];
};

type Placed = {
  weekday: number;
  slot: BellSlot;
  name: string;
  /** Printed like the elective, but it could be the compulsory one. See settleElectives. */
  unsure?: true;
  teacher: string | null;
  room: string | null;
  colour: CellColour | null;
};
type Sheet = Omit<Reading, "kind">;

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const MAX_ISSUES = 120;
/** When the looks disagree about this many things, the picture is the problem. A sharp one gets none, or one. */
const HARD_TO_READ = 5;
/** Minutes a printed time can be from the bells and still mean the same period. */
const CLOSE = 10;

export const buildDraft = (taken: Look[], options: Options): ImportDraft => {
  const issues = new Issues();
  const sheets = taken.map(({ sheet }) => sheet);
  const looks = taken.map(({ sheet, colour }) => {
    const own = new Issues();
    const placed = sheet.cells.flatMap((cell) => place(colour ? cell : { ...cell, colour: null }, options, own));
    return { lessons: onePerSlot(placed, options.schedule, own), issues: own };
  });
  // Trouble with a single look only matters if most of them had it.
  issues.adopt(looks.map((look) => look.issues));
  const lessons = agree(looks.map((look) => look.lessons), options.schedule, issues);
  const hard = issues.count >= HARD_TO_READ;
  if (hard) {
    issues.add("general", "This picture is hard to read, so check every class. A sharp screenshot from a computer works much better, if you can get one.");
  }
  settleElectives(lessons, options.known ?? []);
  settleNames(lessons, issues);
  askAboutCodes(lessons, options, issues);
  checkTeachers(lessons, issues);
  checkRooms(lessons, issues);
  reportUnclear(sheets, lessons, issues);
  checkWholePicture(sheets, lessons, options, issues);

  const week = readWeek(sheets.flatMap(({ headers }) => headers), options.week, hard, issues);
  const subjects = makeSubjects(lessons, options);
  return importDraftSchema.parse({
    week,
    subjects,
    lessons: lessons.map(
      (lesson): Omit<Lesson, "week"> => ({
        weekday: lesson.weekday,
        slotId: lesson.slot.id,
        subjectId: subjectId(lesson.name),
        teacher: lesson.teacher,
        room: lesson.room,
      }),
    ),
    issues: issues.list(),
  });
};

class Issues {
  private readonly found = new Map<string, ImportIssue>();
  /** One issue for each part of each slot is plenty: the first says the most. */
  add(field: ImportIssue["field"], message: string, where: { weekday: number; slot: { id: string } } | { weekday: number } | null = null) {
    const weekday = where?.weekday ?? null;
    const slotId = where && "slot" in where ? where.slot.id : null;
    const key = `${weekday} ${slotId} ${field}${slotId ? "" : ` ${message}`}`;
    if (!this.found.has(key)) this.found.set(key, { weekday, slotId, field, message: message.slice(0, 200) });
  }
  get count() {
    return this.found.size;
  }
  /** Takes on what at least half of these found. */
  adopt(others: Issues[]) {
    for (const [key, issue] of others.flatMap((other) => [...other.found])) {
      if (!this.found.has(key) && others.filter((other) => other.found.has(key)).length * 2 >= others.length) this.found.set(key, issue);
    }
  }
  /** Things about the whole picture first, then in the order of the week. */
  list = () => [...this.found.values()].sort((a, b) => (a.weekday ?? 0) - (b.weekday ?? 0)).slice(0, MAX_ISSUES);
}

const brief = (text: string) => (text.length > 40 ? `${text.slice(0, 39)}…` : text);

// ---- Which period a cell belongs to --------------------------------------------------------------------------------------

/** Minutes past midnight for each time in "8:55 AM to 9:55 AM", "2:20-3:20" or "14.20". With no am or pm, 1 to 6 is the afternoon. */
export const parseTimes = (printed: string | null): number[] =>
  [...(printed ?? "").matchAll(/(\d{1,2})\s*[:.]\s*(\d{2})(?:\s*([ap])\.?\s?m)?/gi)].flatMap((match) => {
    let hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return [];
    const half = match[3]?.toLowerCase();
    if (half === "p" && hour < 12) hour += 12;
    else if (half === "a" && hour === 12) hour = 0;
    else if (!half && hour >= 1 && hour < 7) hour += 12;
    return [hour * 60 + minute];
  });

/** The slot a printed id means: "1", "P1" and "Period 1" are the same one. */
export const slotFromId = (printed: string | null, schedule: BellSchedule): BellSlot | null => {
  const text = plain(printed ?? "").toUpperCase();
  if (!text) return null;
  const find = (id: string) => schedule.slots.find((slot) => slot.id.toUpperCase() === id);
  const number = /^(?:P|PD|PER|PERIOD)?\.?\s*(\d{1,2})$/.exec(text)?.[1];
  if (/^(ROLL ?CALL|HOME ?ROOM|TUTOR)$/.test(text)) return schedule.slots.find((slot) => slot.kind === "home") ?? null;
  return find(text) ?? (number ? find(String(Number(number))) : undefined) ?? schedule.slots.find((slot) => slot.label.toUpperCase() === text) ?? null;
};

/** The slots a pair of printed times covers. More than one for a double period drawn as a single block. */
const slotsFromTimes = (cell: Pick<Cell, "time">, schedule: BellSchedule): BellSlot[] => {
  const [start, end] = parseTimes(cell.time);
  if (start === undefined) return [];
  const byStart = [...schedule.slots].sort((a, b) => Math.abs(toMinutes(a.start) - start) - Math.abs(toMinutes(b.start) - start));
  const first = byStart[0];
  if (Math.abs(toMinutes(first.start) - start) > CLOSE) return [];
  if (end === undefined || end <= toMinutes(first.end) + CLOSE) return [first];
  return schedule.slots.filter((slot) => slot.kind !== "break" && toMinutes(slot.start) >= toMinutes(first.start) && toMinutes(slot.end) <= end + CLOSE);
};

const place = (cell: Omit<Cell, "colour"> & { colour: CellColour | null }, { schedule, yearGroup, catalogue = [] }: Options, issues: Issues): Placed[] => {
  const { name, unsure } = neatName(cell.subject, catalogue, yearGroup);
  // The scale's own numbers sometimes get taken for classes, and so do breaks.
  if (!/\p{L}{2}/u.test(name) || /^(recess|lunch|break|free|free period|weekend)( \d)?$/i.test(name)) return [];
  const weekday = DAYS.indexOf(cell.day) + 1;
  if (weekday > 5) {
    issues.add("general", `${brief(name)} is on a weekend, so it was left out.`);
    return [];
  }

  const printed = slotFromId(cell.slot, schedule);
  const timed = slotsFromTimes(cell, schedule);
  const rail = cell.rail === null ? null : slotFromId(cell.rail, schedule);
  let slots: BellSlot[];
  let doubt: string | null = null;

  if (printed && timed.length) {
    if (timed.some((slot) => slot.id === printed.id)) {
      slots = timed;
      if (timed.length > 1) doubt = `This runs over ${timed.map((slot) => slot.label).join(" and ")}. Check that's right.`;
    } else {
      // Two of the three have to agree. When none do, believe the id.
      slots = rail && timed.some((slot) => slot.id === rail.id) ? timed : [printed];
      doubt = `The period number says ${printed.label} but the time says ${timed[0].label}. Check when this is.`;
    }
  } else if (printed) {
    slots = [printed];
    if (rail && rail.id !== printed.id) doubt = `This is marked ${printed.label} but it's level with ${rail.label}. Check when this is.`;
  } else if (timed.length) {
    slots = timed;
    if (timed.length > 1) doubt = `This runs over ${timed.map((slot) => slot.label).join(" and ")}. Check that's right.`;
    else if (rail && rail.id !== timed[0].id) doubt = `The time says ${timed[0].label} but it's level with ${rail.label}. Check when this is.`;
  } else if (rail) {
    slots = [rail];
  } else {
    issues.add("slot", `We couldn't tell which period ${brief(name)} is in, so it was left out. Add it by hand.`, { weekday });
    return [];
  }

  const teacher = teacherName(cell.teacher);
  return slots.map((slot) => {
    if (doubt) issues.add("slot", doubt, { weekday, slot });
    else if (slot.kind === "break") issues.add("slot", `${brief(name)} landed in ${slot.label}. Check when this is.`, { weekday, slot });
    return {
      weekday,
      slot,
      name,
      unsure,
      // Nobody needs to know who marks the roll, and it's usually misread from the class underneath.
      teacher: slot.kind === "home" ? null : teacher,
      room: roomName(cell.room),
      colour: cell.colour,
    };
  });
};

// ---- Names that are nearly the same ----------------------------------------------------------------------------------------

const count = <T>(items: T[]) => {
  const counts = new Map<T, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  return counts;
};
const digitsOf = (text: string) => text.replace(/\D/g, "");

/**
 * "History (100h)" in a year where everyone has history could be the compulsory one or a one-year elective. It's only the elective
 * if the compulsory one is there too.
 */
const settleElectives = (lessons: Placed[], known: Subject[]) => {
  const names = new Set(lessons.map(({ name }) => name));
  for (const lesson of lessons) {
    const plainName = withoutElective(lesson.name);
    if (!lesson.unsure || names.has(plainName) || known.some(({ id }) => id === subjectId(lesson.name))) continue;
    lesson.name = plainName;
  }
};

/** A class code we can't place, or that could be two subjects. Asked about once, because naming it names every class of it. */
const askAboutCodes = (lessons: Placed[], { catalogue = [], yearGroup }: Options, issues: Issues) => {
  if (!catalogue.length) return;
  const asked = new Set<string>();
  for (const lesson of lessons) {
    if (asked.has(lesson.name) || !looksLikeCode(lesson.name) || recognise(lesson.name, catalogue, yearGroup)) continue;
    asked.add(lesson.name);
    issues.add("subject", `“${brief(lesson.name)}” looks like a class code. Choose the subject it's for.`, lesson);
  }
};

/** One wrong letter shouldn't make a second subject. The spelling seen most wins, and the odd one out is pointed at. */
const settleNames = (placed: Placed[], issues: Issues) => {
  const names = [...count(placed.map(({ name }) => name))].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const settled: string[] = [];
  const meant = new Map<string, string>();
  for (const name of names) {
    const same = settled.find((other) => subjectId(other) === subjectId(name));
    const near = settled.find((other) => Math.min(other.length, name.length) >= 6 && digitsOf(other) === digitsOf(name) && editDistance(other.toLowerCase(), name.toLowerCase(), 1) <= 1);
    if (same) meant.set(name, same);
    else if (near) meant.set(name, near);
    else settled.push(name);
  }
  for (const lesson of placed) {
    const name = meant.get(lesson.name);
    if (!name) continue;
    if (subjectId(name) !== subjectId(lesson.name)) issues.add("subject", `This looked like “${brief(lesson.name)}”. We took it to be ${brief(name)}.`, lesson);
    lesson.name = name;
  }
};

const onePerSlot = (placed: Placed[], schedule: BellSchedule, issues: Issues): Placed[] => {
  const kept = new Map<string, Placed>();
  for (const lesson of placed) {
    const key = `${lesson.weekday} ${lesson.slot.id}`;
    const other = kept.get(key);
    if (!other) {
      kept.set(key, lesson);
      continue;
    }
    if (other.name === lesson.name) {
      // The same class read twice. Between them they may have the teacher and the room.
      other.teacher ??= lesson.teacher;
      other.room ??= lesson.room;
      continue;
    }
    issues.add("subject", `Two classes were in this spot: ${brief(other.name)} and ${brief(lesson.name)}. We kept ${brief(other.name)}.`, lesson);
  }
  return inOrder([...kept.values()], schedule);
};

/** Puts the looks together, slot by slot. */
const agree = (looks: Placed[][], schedule: BellSchedule, issues: Issues): Placed[] => {
  if (looks.length === 1) return looks[0];
  const bySlot = Map.groupBy(looks.flat(), ({ weekday, slot }) => `${weekday} ${slot.id}`);
  const lessons = [...bySlot.values()].flatMap((seen): Placed[] => {
    const first = seen[0];
    if (seen.length * 2 < looks.length) {
      issues.add("subject", `There might be ${brief(first.name)} here, but we couldn't be sure. Check this period.`, first);
      return [];
    }
    if (seen.length * 2 === looks.length) issues.add("subject", "We only half saw this one. Check the class.", first);
    const [name, otherNames] = vote(seen.map((look) => look.name), subjectId);
    if (otherNames.length) issues.add("subject", `This could be ${either([name, ...otherNames])}. Check the class.`, first);
    // What another look called a different class says nothing about this one's teacher or room.
    const same = seen.filter((look) => subjectId(look.name) === subjectId(name));
    const [teacher, otherTeachers] = vote(same.map((look) => look.teacher), (value) => value?.toLowerCase() ?? "");
    if (otherTeachers.length) issues.add("teacher", `The teacher could be ${either([teacher, ...otherTeachers])}. Check the name.`, first);
    const [room, otherRooms] = vote(same.map((look) => look.room), (value) => value?.toLowerCase() ?? "");
    if (otherRooms.length) issues.add("room", `The room could be ${either([room, ...otherRooms])}. Check the number.`, first);
    const colours = same.flatMap((look) => look.colour ?? []);
    return [{ ...first, name, teacher, room, colour: colours.length ? vote(colours, String)[0] : null }];
  });
  return inOrder(lessons, schedule);
};

/** The most common answer, with the earliest look deciding a tie, and whatever else was said. */
const vote = <T>(answers: T[], same: (answer: T) => string): [T, T[]] => {
  const groups = [...Map.groupBy(answers, same).values()].sort((a, b) => b.length - a.length);
  return [groups[0][0], groups.slice(1).map((group) => group[0])];
};

const either = (options: (string | null)[]) => {
  const names = options.map((option) => (option === null ? "nothing" : `“${brief(option)}”`));
  return `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
};

const inOrder = (lessons: Placed[], schedule: BellSchedule) => {
  const order = new Map(schedule.slots.map((slot, i) => [slot.id, i]));
  return lessons.sort((a, b) => a.weekday - b.weekday || order.get(a.slot.id)! - order.get(b.slot.id)!);
};

/** Teachers whose names are a letter or so apart are probably one teacher. Two different names are just two teachers. */
const checkTeachers = (lessons: Placed[], issues: Issues) => {
  const taught = lessons.filter((lesson) => lesson.teacher);
  for (const lesson of taught) {
    if (/\d/.test(lesson.teacher!)) issues.add("teacher", `“${brief(lesson.teacher!)}” has a number in it. Check the name.`, lesson);
  }
  const names = [...count(taught.map(({ teacher }) => teacher!))].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  names.forEach((name, i) => {
    const usual = names.slice(0, i).find((other) => {
      const [a, b] = [other, name].map((text) => text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ""));
      if (editDistance(a, b, 2) > (Math.min(a.length, b.length) >= 10 ? 2 : 1)) return false;
      // J Lee and K Lee can both be real, so a different first letter only counts within one subject.
      if (a[0] === b[0] || a.split(" ").slice(1).join() !== b.split(" ").slice(1).join()) return true;
      return taught.some((x) => x.teacher === other && taught.some((y) => y.teacher === name && y.name === x.name));
    });
    if (!usual) return;
    for (const lesson of taught) {
      if (lesson.teacher === name) issues.add("teacher", `“${brief(name)}” here, but “${brief(usual)}” somewhere else. Check the name.`, lesson);
    }
  });
};

/** The same class with the same teacher in rooms one character apart, such as 113 and 118. */
const checkRooms = (lessons: Placed[], issues: Issues) => {
  const groups = Map.groupBy(
    lessons.filter((lesson) => lesson.room),
    (lesson) => `${lesson.name} ${lesson.teacher ?? ""}`,
  );
  for (const group of groups.values()) {
    const rooms = [...count(group.map(({ room }) => room!))].sort((a, b) => b[1] - a[1]).map(([room]) => room);
    rooms.forEach((room, i) => {
      const usual = rooms.slice(0, i).find((other) => other.length > 1 && other.length === room.length && editDistance(other, room, 1) === 1);
      if (!usual) return;
      for (const lesson of group) {
        if (lesson.room === room) issues.add("room", `Room ${room} here, but ${usual} the other time. Check the number.`, lesson);
      }
    });
  }
};

/** What the model itself wasn't sure of, in any of the looks. */
const reportUnclear = (sheets: Sheet[], lessons: Placed[], issues: Issues) => {
  const unsure = new Set(sheets.flatMap(({ unclear }) => unclear.map(({ day, slot, part }) => `${DAYS.indexOf(day) + 1} ${slot} ${part}`)));
  for (const lesson of lessons) {
    const is = (part: string) => unsure.has(`${lesson.weekday} ${lesson.slot.id} ${part}`);
    if (is("subject")) issues.add("subject", "This was hard to read. Check the class.", lesson);
    if (is("teacher") && lesson.slot.kind !== "home") {
      issues.add("teacher", lesson.teacher ? "This was hard to read. Check the teacher." : "There's a teacher here we couldn't read.", lesson);
    }
    if (is("room")) issues.add("room", lesson.room ? "This was hard to read. Check the room." : "There's a room here we couldn't read.", lesson);
    if (is("slot")) issues.add("slot", "It was hard to tell which period this is. Check when it's on.", lesson);
  }
};

// ---- The picture as a whole ---------------------------------------------------------------------------------------------------

const checkWholePicture = (sheets: Sheet[], lessons: Placed[], { schedule, yearGroup }: Options, issues: Issues) => {
  const { cells } = sheets[0];
  const most = (test: (sheet: Sheet) => boolean) => sheets.filter(test).length * 2 > sheets.length;
  const years = [...count(cells.flatMap(({ subject }) => yearsIn(subject).slice(0, 1)))].sort((a, b) => b[1] - a[1]);
  if (years[0] && years[0][0] !== yearGroup && years[0][1] >= 3) {
    issues.add("general", `This looks like a Year ${years[0][0]} timetable, and you're in Year ${yearGroup}. Check it's yours.`);
  } else {
    const starts = cells.flatMap((cell) => parseTimes(cell.time).slice(0, 1));
    const off = starts.filter((start) => schedule.slots.every((slot) => Math.abs(toMinutes(slot.start) - start) > 5));
    if (off.length >= 3 && off.length * 2 >= starts.length) {
      issues.add("general", `The times in this picture don't match Year ${yearGroup}'s bells, so check every class is in the right period.`);
    }
  }
  if (most((sheet) => sheet.more_weeks)) issues.add("general", "There's more than one week in this picture. We read the first one.");
  if (!lessons.length) return;

  const missing = DAY_NAMES.filter((_, i) => !lessons.some((lesson) => lesson.weekday === i + 1));
  if (missing.length >= 3) {
    const shown = DAY_NAMES.filter((day) => !missing.includes(day));
    issues.add("general", `This only shows ${shown.join(" and ")}. Add the other days by hand, or use a picture of the whole week.`);
  } else {
    for (const day of missing) issues.add("general", `Nothing was found for ${day}. Check it isn't cut off.`, { weekday: DAY_NAMES.indexOf(day) + 1 });
    if (!missing.length && most((sheet) => sheet.cut_off)) issues.add("general", "An edge of the picture is cut off, so check nothing is missing.");
  }
};

const readWeek = (headers: Reading["headers"], asked: Week | null, hard: boolean, issues: Issues): Week | null => {
  // "MonB" is the evidence. The model's own answer is only for headers laid out some other way.
  const letters = headers.flatMap(({ text, week }) => {
    const printed = /\b(?:mon|tues?|wed|thu(?:rs)?|fri)(?:day)?\s*-?\s*([AB])\b/i.exec(plain(text)) ?? /\bw(?:ee)?k\s*([AB])\b/i.exec(plain(text));
    return printed ? [printed[1].toUpperCase() as Week] : week ? [week] : [];
  });
  const a = letters.filter((letter) => letter === "A").length;
  const b = letters.length - a;
  // A whole timetable in the wrong week is the worst mistake there is, so when it's a blur the student is asked.
  if (!letters.length || a === b || (hard && a && b)) {
    if (letters.length) issues.add("week", "We couldn't tell if this is Week A or Week B. Check which week it is.");
    else if (!asked) issues.add("week", "The picture doesn't say if this is Week A or Week B.");
    return asked;
  }
  const week: Week = a > b ? "A" : "B";
  if (hard) issues.add("week", `We think this is Week ${week}, but it was hard to read. Check that's right.`);
  else if (a && b) issues.add("week", `Most days say Week ${week}, but not all of them. Check which week this is.`);
  else if (asked && asked !== week) issues.add("week", `You chose Week ${asked}, but the picture says Week ${week}. Check which week this is.`);
  return week;
};

const makeSubjects = (lessons: Placed[], { known = [], catalogue = [], yearGroup }: Options): Subject[] => {
  const mine = new Map(known.map((subject) => [subject.id, subject]));
  const groups = [...Map.groupBy(lessons, ({ name }) => subjectId(name))];
  // The school's usual colours come first, so a subject looks the same to everyone. After that the most common subjects choose, then
  // whichever comes first in the week.
  const order = groups
    .map(([id, group], i) => ({ id, group, i, usual: recognise(group[0].name, catalogue, yearGroup)?.colour }))
    .sort((a, b) => Number(a.usual === undefined) - Number(b.usual === undefined) || b.group.length - a.group.length || a.i - b.i);
  const colours = assignColours(
    order.map(({ id, group, usual }) => ({ id, usual, colour: vote(group.map(({ colour }) => colour ?? "white"), String)[0] })),
    new Map(known.map(({ id, colour }) => [id, colour])),
  );
  const taken = new Set(known.map(({ short }) => short));
  return groups.map(([id, group]) => {
    const existing = mine.get(id);
    if (existing) return existing;
    const name = group[0].name;
    const short = shortCode(name, taken);
    taken.add(short);
    return { id, name, short, colour: colours.get(id)! };
  });
};
