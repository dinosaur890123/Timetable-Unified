import { describe, expect, it } from "vitest";
import { sghs } from "@/lib/schools/sghs";
import { mergeWeek } from "@/lib/timetable/engine";
import { importDraftSchema, timetableSchema, type ImportDraft, type Subject } from "@/lib/timetable/types";
import { buildDraft, parseTimes, slotFromId, type Look, type Options } from "./draft";
import { DAYS, instructionsFor, readingSchema, type Cell, type Reading } from "./reading";

const schedule = sghs.defaults.schedules[0];
const TIMES: Record<string, string> = { 1: "8:55 AM to 9:55 AM", 2: "10:00 AM to 11:00 AM", 3: "11:20 AM to 12:20 PM", 4: "12:25 PM to 1:25 PM", 5: "2:20 PM to 3:20 PM" };

const cell = (day: Cell["day"], slot: string, subject: string, values: Partial<Cell> = {}): Cell => ({
  day,
  slot,
  rail: schedule.slots.some(({ id }) => id === slot) ? slot : null,
  time: TIMES[slot] ?? null,
  subject: `${subject} Yr9`,
  teacher: "T QUILL",
  room: "204",
  colour: "red",
  ...values,
});
const headers = (week: string) => DAYS.slice(0, 5).map((day, i) => ({ day, text: `${day.toUpperCase()} ${11 + i} ${day[0].toUpperCase()}${day.slice(1)}${week}`, week: null }));
/** One class on each day, so nothing's said about missing ones. */
const filler = DAYS.slice(0, 5).map((day) => cell(day, "1", "English", { teacher: "M ASHBY", room: "207", colour: "yellow" }));

const sheet = (cells: Cell[], values: Partial<Omit<Reading, "kind">> = {}): Look["sheet"] => ({ headers: headers("B"), more_weeks: false, cut_off: false, cells: [...filler, ...cells], unclear: [], ...values });
const draftOf = (looks: Look["sheet"][], options: Partial<Options> = {}): ImportDraft => {
  const draft = buildDraft(looks.map((one) => ({ sheet: one, colour: true })), { schedule, yearGroup: 9, week: null, ...options });
  // Whatever goes in, what comes out can be saved.
  expect(importDraftSchema.safeParse(draft).success).toBe(true);
  expect(timetableSchema.safeParse(mergeWeek(null, "B", draft, { yearGroup: 9, schoolYear: 2026 })).success).toBe(true);
  return draft;
};
const one = (cells: Cell[], values: Partial<Omit<Reading, "kind">> = {}, options: Partial<Options> = {}) => draftOf([sheet(cells, values)], options);
const at = (draft: ImportDraft, weekday: number, slotId: string) => {
  const lesson = draft.lessons.find((l) => l.weekday === weekday && l.slotId === slotId);
  return lesson && { ...lesson, subject: draft.subjects.find(({ id }) => id === lesson.subjectId)!.name };
};
const messages = (draft: ImportDraft) => draft.issues.map(({ message }) => message);

describe("an ordinary week", () => {
  it("comes out clean", () => {
    const draft = one([
      cell("tue", "3", "Design & Technology (200h)", { teacher: "L MCTAVISH", room: "108", colour: "purple" }),
      cell("thu", "HR", "Hive", { teacher: null, room: null, time: null, colour: "white" }),
      cell("fri", "2", "Assembly", { teacher: null, room: null, colour: "white" }),
    ]);
    expect(draft.week).toBe("B");
    expect(draft.issues).toEqual([]);
    expect(at(draft, 2, "3")).toMatchObject({ subject: "Design & Technology", teacher: "L McTavish", room: "108", subjectId: "design-technology" });
    expect(at(draft, 4, "HR")).toMatchObject({ subject: "Hive", teacher: null });
    expect(at(draft, 5, "2")).toMatchObject({ subject: "Assembly", teacher: null, room: null });
    expect(draft.subjects.find(({ id }) => id === "english")).toEqual({ id: "english", name: "English", short: "ENG", colour: 1 });
  });

  it("never gives roll call a teacher", () => {
    expect(at(one([cell("mon", "HR", "Sport", { teacher: "K ROWE" })]), 1, "HR")).toMatchObject({ subject: "Sport", teacher: null });
  });

  it("keeps the names and colours a student already has", () => {
    const known: Subject[] = [{ id: "english", name: "Eng w/ friends", short: "E", colour: 4 }];
    const draft = one([cell("tue", "2", "Drama", { colour: "green" })], {}, { known });
    expect(draft.subjects.find(({ id }) => id === "english")).toEqual(known[0]);
    expect(draft.subjects.find(({ id }) => id === "drama")!.colour).not.toBe(4);
  });
});

describe("which period", () => {
  it.each([
    ["1", "1"],
    ["P1", "1"],
    ["Period 1", "1"],
    ["period 01", "1"],
    ["hr", "HR"],
    ["Roll Call", "HR"],
    ["Hive", "HR"],
    ["R1", "R1"],
    ["Recess", "R1"],
    ["17", null],
    ["", null],
    [null, null],
  ])("%s", (printed, id) => expect(slotFromId(printed, schedule)?.id ?? null).toBe(id));

  it.each([
    ["8:55 AM to 9:55 AM", [535, 595]],
    ["2:20 PM to 3:20 PM", [860, 920]],
    ["2:20-3:20", [860, 920]],
    ["14.20", [860]],
    ["12:25pm – 1:25pm", [745, 805]],
    ["12:05 am", [5]],
    ["25:99", []],
    ["period one", []],
    [null, []],
  ])("%s", (printed, minutes) => expect(parseTimes(printed)).toEqual(minutes));

  it("comes from the number, the time or the scale, whichever there is", () => {
    expect(at(one([cell("mon", "3", "Music", { time: null, rail: null })]), 1, "3")).toBeTruthy();
    expect(at(one([cell("mon", "3", "Music", { slot: null, rail: null })]), 1, "3")).toBeTruthy();
    expect(at(one([cell("mon", "3", "Music", { slot: null, time: null })]), 1, "3")).toBeTruthy();
    expect(at(one([cell("mon", "3", "Music", { slot: null, rail: null, time: "11:24 am" })]), 1, "3")).toBeTruthy();
  });

  it("is settled by two against one, and pointed at", () => {
    const timeAndScale = one([cell("mon", "3", "Music", { slot: "8", rail: "3" }), cell("tue", "3", "Music", { slot: "5" })]);
    expect(at(timeAndScale, 1, "3")).toBeTruthy();
    expect(at(timeAndScale, 2, "3")).toBeTruthy();
    expect(timeAndScale.issues).toEqual([{ weekday: 2, slotId: "3", field: "slot", message: "The period number says Period 5 but the time says Period 3. Check when this is." }]);
    const alone = one([cell("mon", "3", "Music", { rail: null, time: TIMES[4] })]);
    expect(at(alone, 1, "3")).toBeTruthy();
    expect(alone.issues[0]).toMatchObject({ slotId: "3", field: "slot" });
    expect(messages(one([cell("mon", "3", "Music", { rail: "4", time: null })]))).toEqual(["This is marked Period 3 but it's level with Period 4. Check when this is."]);
  });

  it("can be two, for a double drawn as one block", () => {
    const draft = one([cell("mon", "3", "Music", { time: "11:20 AM to 1:25 PM" })]);
    expect(at(draft, 1, "3")).toBeTruthy();
    expect(at(draft, 1, "4")).toBeTruthy();
    expect(messages(draft)).toContain("This runs over Period 3 and Period 4. Check that's right.");
  });

  it("isn't made up when there's nothing to go on", () => {
    const draft = one([cell("wed", "x", "Music", { rail: null })]);
    expect(draft.lessons).toHaveLength(5);
    expect(draft.issues).toEqual([{ weekday: 3, slotId: null, field: "slot", message: "We couldn't tell which period Music is in, so it was left out. Add it by hand." }]);
  });
});

describe("things that aren't classes", () => {
  it("are left out", () => {
    const draft = one([cell("mon", "R1", "Recess"), cell("mon", "L1", "Lunch 1"), cell("tue", "0", "0", { subject: "0" }), cell("tue", "2", "", { subject: " " })]);
    expect(draft.lessons).toHaveLength(5);
    expect(draft.issues).toEqual([]);
  });
  it("include weekends, with a word about it", () => {
    const draft = one([cell("sat", "1", "Rowing")]);
    expect(draft.lessons).toHaveLength(5);
    expect(messages(draft)).toEqual(["Rowing is on a weekend, so it was left out."]);
  });
  it("but a real class at lunch is kept and pointed at", () => {
    const draft = one([cell("mon", "L1", "Choir")]);
    expect(at(draft, 1, "L1")).toMatchObject({ subject: "Choir" });
    expect(draft.issues).toMatchObject([{ weekday: 1, slotId: "L1", field: "slot" }]);
  });
});

describe("what looks wrong", () => {
  it("points at two classes in one spot, and keeps the first", () => {
    const draft = one([cell("mon", "2", "Music"), cell("mon", "2", "Drama")]);
    expect(at(draft, 1, "2")).toMatchObject({ subject: "Music" });
    expect(draft.issues).toEqual([{ weekday: 1, slotId: "2", field: "subject", message: "Two classes were in this spot: Music and Drama. We kept Music." }]);
  });
  it("puts together the same class read twice", () => {
    const draft = one([cell("mon", "2", "Music", { room: null }), cell("mon", "2", "Music", { teacher: null })]);
    expect(at(draft, 1, "2")).toMatchObject({ teacher: "T Quill", room: "204" });
    expect(draft.issues).toEqual([]);
  });
  it("fixes a one-letter slip in a class name, and says so", () => {
    const draft = one([cell("mon", "2", "Mathematics"), cell("tue", "2", "Mathematics"), cell("wed", "2", "Mathernatics".replace("rn", "m").replace("tics", "tlcs"))]);
    expect(at(draft, 3, "2")!.subject).toBe("Mathematics");
    expect(draft.issues).toMatchObject([{ weekday: 3, slotId: "2", field: "subject" }]);
  });
  it("leaves classes alone that differ by a number", () => {
    const draft = one([cell("mon", "2", "Textiles 1"), cell("tue", "2", "Textiles 2")]);
    expect(draft.subjects.map(({ name }) => name)).toEqual(expect.arrayContaining(["Textiles 1", "Textiles 2"]));
    expect(draft.issues).toEqual([]);
  });
  it("points at a teacher spelt nearly the same as another", () => {
    const draft = one([cell("mon", "2", "Music", { teacher: "R FENWICK" }), cell("tue", "2", "Music", { teacher: "R FENWICK" }), cell("wed", "2", "Drama", { teacher: "R FENWlCK" })]);
    expect(draft.issues).toMatchObject([{ weekday: 3, slotId: "2", field: "teacher" }]);
  });
  it("accepts that a class can have two teachers, and two teachers one surname", () => {
    expect(one([cell("mon", "2", "Music", { teacher: "R FENWICK" }), cell("tue", "2", "Music", { teacher: "D OKAFOR" })]).issues).toEqual([]);
    expect(one([cell("mon", "2", "Music", { teacher: "J LEE" }), cell("tue", "2", "Drama", { teacher: "K LEE" })]).issues).toEqual([]);
  });
  it("points at a room one digit away from the usual, but not at a different room", () => {
    const rooms = (...list: string[]) => one(list.map((room, i) => cell(DAYS[i], "2", "Music", { room }))).issues;
    expect(rooms("113", "113", "119")).toEqual([{ weekday: 3, slotId: "2", field: "room", message: "Room 119 here, but 113 the other time. Check the number." }]);
    expect(rooms("113", "113", "220")).toEqual([]);
  });
  it("passes on what the model wasn't sure of", () => {
    const unclear: Reading["unclear"] = [
      { day: "mon", slot: "2", part: "teacher" },
      { day: "mon", slot: "2", part: "room" },
      { day: "fri", slot: "5", part: "room" }, // nothing there
    ];
    const draft = one([cell("mon", "2", "Music", { room: null })], { unclear });
    expect(messages(draft)).toEqual(["This was hard to read. Check the teacher.", "There's a room here we couldn't read."]);
  });
});

describe("which week", () => {
  it("is what the headers say", () => {
    expect(one([], { headers: headers("A") }).week).toBe("A");
    expect(one([], { headers: [{ day: "mon", text: "Week A", week: null }] }).week).toBe("A");
    expect(one([], { headers: [{ day: "mon", text: "Monday", week: "B" }] }).week).toBe("B");
  });
  it("is asked for when they don't", () => {
    const bare = { headers: [{ day: "mon" as const, text: "MON 11", week: null }] };
    expect(one([], bare)).toMatchObject({ week: null, issues: [{ field: "week", message: "The picture doesn't say if this is Week A or Week B." }] });
    expect(one([], bare, { week: "A" })).toMatchObject({ week: "A", issues: [] });
  });
  it("believes the picture over the student, but says so", () => {
    expect(one([], {}, { week: "A" })).toMatchObject({ week: "B", issues: [{ field: "week", message: "You chose Week A, but the picture says Week B. Check which week this is." }] });
  });
  it("doesn't guess between two", () => {
    expect(one([], { headers: [headers("A")[0], headers("B")[1]] }).week).toBeNull();
    const mostly = one([], { headers: [...headers("A").slice(0, 1), ...headers("B").slice(1)] });
    expect(mostly).toMatchObject({ week: "B", issues: [{ field: "week" }] });
  });
  it("isn't fooled by the name of a day", () => {
    expect(one([], { headers: [{ day: "sat", text: "SAT 16 Weekend", week: null }] }).week).toBeNull();
  });
});

describe("the picture as a whole", () => {
  it("notices days that are missing", () => {
    const some = (days: number) => draftOf([{ ...sheet([]), cells: filler.slice(0, days) }]);
    expect(some(4).issues).toEqual([{ weekday: 5, slotId: null, field: "general", message: "Nothing was found for Friday. Check it isn't cut off." }]);
    expect(messages(some(1))).toEqual(["This only shows Monday. Add the other days by hand, or use a picture of the whole week."]);
  });
  it("notices another year's timetable", () => {
    const other = filler.map((c) => ({ ...c, subject: "English Yr10" }));
    expect(messages(draftOf([{ ...sheet([]), cells: other }]))).toEqual(["This looks like a Year 10 timetable, and you're in Year 9. Check it's yours."]);
  });
  it("notices another school's bells", () => {
    const odd = filler.map((c) => ({ ...c, time: "9:05 AM to 10:01 AM" }));
    expect(messages(draftOf([{ ...sheet([]), cells: odd }]))).toContain("The times in this picture don't match Year 9's bells, so check every class is in the right period.");
  });
  it("mentions an edge that's cut off, and a second week", () => {
    expect(messages(one([], { cut_off: true, more_weeks: true }))).toEqual([
      "There's more than one week in this picture. We read the first one.",
      "An edge of the picture is cut off, so check nothing is missing.",
    ]);
  });
});

describe("comparing several looks", () => {
  const look = (values: Partial<Cell>) => sheet([cell("mon", "4", "Visual Arts", { teacher: "S LARKIN", room: "101", ...values })]);

  it("is quiet when they agree", () => {
    expect(draftOf([look({}), look({}), look({})]).issues).toEqual([]);
  });
  it("takes the answer most of them gave, and says what else it could be", () => {
    const draft = draftOf([look({ room: "181" }), look({}), look({})]);
    expect(at(draft, 1, "4")).toMatchObject({ room: "101" });
    expect(draft.issues).toEqual([{ weekday: 1, slotId: "4", field: "room", message: "The room could be “101” or “181”. Check the number." }]);
  });
  it("prefers the first look when nobody agrees", () => {
    const draft = draftOf([look({ teacher: "S LARKIN" }), look({ teacher: "S LAKIN" }), look({ teacher: null })]);
    expect(at(draft, 1, "4")).toMatchObject({ teacher: "S Larkin" });
    expect(messages(draft)).toEqual(["The teacher could be “S Larkin”, “S Lakin” or nothing. Check the name."]);
  });
  it("doesn't take a class only one of them saw", () => {
    const draft = draftOf([sheet([]), sheet([]), look({})]);
    expect(at(draft, 1, "4")).toBeUndefined();
    expect(draft.issues).toMatchObject([{ weekday: 1, slotId: "4", field: "subject" }]);
    expect(at(draftOf([sheet([]), look({}), look({})]), 1, "4")).toBeTruthy();
    // With only two looks there's no majority, so it's kept and pointed at.
    const split = draftOf([sheet([]), look({})]);
    expect(at(split, 1, "4")).toBeTruthy();
    expect(messages(split)).toEqual(["We only half saw this one. Check the class."]);
  });
  it("doesn't judge colours by a look without any", () => {
    const grey = { ...look({ colour: "grey" }), cells: look({ colour: "grey" }).cells.map((c) => ({ ...c, colour: "grey" as const })) };
    const draft = buildDraft([{ sheet: look({ colour: "magenta" }), colour: true }, { sheet: grey, colour: false }, { sheet: grey, colour: false }], { schedule, yearGroup: 9, week: null });
    expect(draft.subjects.find(({ id }) => id === "visual-arts")!.colour).toBe(11);
  });
  it("warns about the whole picture when there's a lot to check, and doesn't trust the week", () => {
    const blurry = (room: string, week: string) => ({ ...sheet([]), headers: headers(week), cells: filler.map((c, i) => ({ ...c, room: `${room}${i}` })) });
    const draft = draftOf([blurry("20", "B"), blurry("28", "B"), blurry("26", "B")]);
    expect(draft.issues[0].message).toMatch(/hard to read/);
    expect(draft).toMatchObject({ week: "B" });
    expect(messages(draft)).toContain("We think this is Week B, but it was hard to read. Check that's right.");
    expect(draftOf([blurry("20", "B"), blurry("28", "B"), blurry("26", "A")]).week).toBeNull();
  });
});

it("survives anything", () => {
  const nasty = ["", " ", "\u0000", "Yr9", "()", "x".repeat(5000), "😀", "\u202e", "<b>", "null", "NaN", "-1", "99:99", "Lunch", "__proto__", "constructor"];
  let seed = 7;
  const pick = <T,>(list: readonly T[]): T => list[(seed = (seed * 48271) % 2147483647) % list.length];
  for (let round = 0; round < 60; round++) {
    const cells = Array.from({ length: 40 }, () => ({
      day: pick(DAYS),
      slot: pick([...nasty, "1", "HR", null]),
      rail: pick([...schedule.slots.map(({ id }) => id), null]),
      time: pick([...nasty, "8:55 AM to 11:00 PM", null]),
      subject: pick([...nasty, "Maths", "Mathz", "Science"]),
      teacher: pick([...nasty, "J SMITH", null]),
      room: pick([...nasty, "101", "181", null]),
      colour: pick(["red", "white", "black"] as const),
    }));
    const looks = Array.from({ length: 1 + (round % 3) }, () => ({ ...sheet([]), cells: cells.filter(() => pick([true, true, false])) }));
    const draft = draftOf(looks);
    expect(draft.issues.every(({ message }) => message.length <= 200)).toBe(true);
  }
});

describe("the question", () => {
  it("lists this year's slots and allows no others", () => {
    const text = instructionsFor(schedule, "Hive");
    expect(text).toContain("1: Period 1, 8:55 AM to 9:55 AM");
    expect(text).toContain("HR: Hive, 2:05 PM to 2:20 PM");
    const shape = readingSchema(schedule.slots.map(({ id }) => id));
    const good = { kind: "timetable", headers: headers("A"), more_weeks: false, cut_off: false, cells: [cell("mon", "1", "Music")], unclear: [] };
    expect(shape.safeParse(good).success).toBe(true);
    expect(shape.safeParse({ ...good, cells: [{ ...cell("mon", "1", "Music"), rail: "7" }] }).success).toBe(false);
  });
});

describe("the school's own subjects", () => {
  const school = { catalogue: sghs.subjects };
  const names = (draft: ImportDraft) => draft.subjects.map(({ name }) => name).sort();

  it("get one neat name however they're printed", () => {
    const draft = one([cell("tue", "2", "Textiles (200h)"), cell("wed", "2", "TEXTILES TECHNOLOGY"), cell("thu", "2", "Computer Tech (100h)")], {}, school);
    expect(names(draft)).toEqual(["Computing Technology", "English", "Textiles Technology"]);
    expect(draft.issues.filter(({ field }) => field === "subject")).toEqual([]);
  });

  it("settles a misread name without asking, because there's only one thing it could be", () => {
    const draft = draftOf([sheet([cell("tue", "2", "Commerce")]), sheet([cell("tue", "2", "Comrnerce")]), sheet([cell("tue", "2", "Cornmerce")])], school);
    expect(at(draft, 2, "2")?.subject).toBe("Commerce");
    expect(draft.issues).toEqual([]);
  });

  it("wears the school's colours, whatever a look made of them", () => {
    const draft = one([cell("tue", "2", "PDHPE", { colour: "lime" }), cell("wed", "2", "Geography", { colour: "khaki" }), cell("thu", "2", "Assembly", { colour: "white" }), cell("fri", "2", "Commerce", { colour: "green" })], {}, school);
    const colours = Object.fromEntries(draft.subjects.map(({ id, colour }) => [id, colour]));
    expect(colours).toMatchObject({ english: 1, pdhpe: 4, geography: 3, assembly: 7 });
    expect(new Set(Object.values(colours)).size).toBe(5);
  });

  it("keeps history and elective history apart in Year 10", () => {
    const ten = { ...school, yearGroup: 10 };
    const history = (day: Cell["day"], printed: string) => ({ ...cell(day, "2", ""), subject: printed });
    expect(names(one([history("tue", "History Yr10"), history("wed", "History (200h) Yr10")], {}, ten))).toEqual(["Elective History", "English", "History"]);
    expect(names(one([history("tue", "History Yr10"), history("wed", "History (100h) Yr10")], {}, ten))).toEqual(["Elective History", "English", "History"]);
    // On its own, 100 hours is most likely the one everyone has.
    expect(names(one([history("tue", "History (100h) Yr10")], {}, ten))).toEqual(["English", "History"]);
  });

  it("reads class codes, and asks once about one it can't place", () => {
    const draft = one([cell("tue", "2", "Ma 3"), cell("wed", "2", "9MA3"), cell("thu", "2", "Com 1"), cell("fri", "2", "Com 1")], {}, school);
    expect(names(draft)).toEqual(["Com 1", "English", "Mathematics"]);
    expect(messages(draft)).toEqual(["“Com 1” looks like a class code. Choose the subject it's for."]);
  });
});
