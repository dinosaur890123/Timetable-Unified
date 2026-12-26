import { describe, expect, it } from "vitest";
import { sghs } from "@/lib/schools/sghs";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { timetableSchema, type ImportDraft, type Subject } from "@/lib/timetable/types";
import {
  addSubject, applyWeek, classesOf, clear, countClasses, detailsFor, edit, editMany, editSubjectDetails, EMPTY, fitTo, flaggedKeys, flagsAt, fromImport, fromTimetable, hasClasses, move, nextFlag, put, recolour, record, redo,
  removeSubject, rename, sameAs, settle, startHistory, toLessons, undo, type WeekDraft,
} from "./editor";

const schedule = sghs.defaults.schedules[0];
const year = { yearGroup: 9, schoolYear: 2026 };
const full = sampleTimetable();
const weekB = fromTimetable(full, "B", schedule);
const add = (week: WeekDraft, name: string, known?: Subject[]) => addSubject(week, name, known)!;

const draft: ImportDraft = {
  week: "B",
  subjects: full.subjects,
  lessons: full.lessons.filter((l) => l.week === "B").map(({ weekday, slotId, subjectId, teacher, room }) => ({ weekday, slotId, subjectId, teacher, room })),
  issues: [
    { weekday: null, slotId: null, field: "general", message: "An edge of the picture is cut off." },
    { weekday: 3, slotId: null, field: "general", message: "Nothing was found for Wednesday." },
    { weekday: null, slotId: null, field: "week", message: "The picture doesn't say if this is Week A or Week B." },
    { weekday: 4, slotId: "1", field: "room", message: "This was hard to read. Check the room." },
    { weekday: 2, slotId: "3", field: "teacher", message: "This was hard to read. Check the teacher." },
    { weekday: 2, slotId: "3", field: "room", message: "This was hard to read. Check the room." },
  ],
};
const read = fromImport(draft, schedule).week;

describe("starting", () => {
  it("sorts what the reader said into slots, the picture, and the week", () => {
    const { week, notices, weekNote } = fromImport(draft, schedule);
    expect(countClasses(week)).toBe(30);
    expect(notices).toEqual(["An edge of the picture is cut off.", "Nothing was found for Wednesday."]);
    expect(weekNote).toMatch(/doesn't say/);
    expect(flaggedKeys(week, schedule)).toEqual(["23", "41"]);
  });
  it("gives the half of Sport that's in roll call the same teacher and room as the rest of it", () => {
    const printed = { ...draft, lessons: draft.lessons.map((l) => (l.slotId === "HR" ? { ...l, teacher: null, room: null } : l)) };
    const { cells } = fromImport(printed, schedule).week;
    expect(cells["4HR"]).toEqual(cells["45"]);
    expect(cells["1HR"]).toEqual({ subjectId: "hive", teacher: null, room: null });
  });
  it("brings every subject along to fill in the other week, with who and where", () => {
    const blank = fromTimetable(full, null, schedule);
    expect(countClasses(blank)).toBe(0);
    expect(blank.subjects).toHaveLength(full.subjects.length);
    expect(put(blank, "11", "science").cells["11"]).toEqual({ subjectId: "science", teacher: "R Fenwick", room: "217" });
  });
});

describe("checking", () => {
  it("goes from one doubt to the next and round again", () => {
    expect(nextFlag(read, schedule, null)).toBe("23");
    expect(nextFlag(read, schedule, "23")).toBe("41");
    expect(nextFlag(read, schedule, "41")).toBe("23");
    expect(nextFlag(settle(settle(read, "23"), "41"), schedule, null)).toBeNull();
  });
  it("settles only the part that was changed", () => {
    const next = edit(read, "23", { room: "118" });
    expect(flagsAt(next, "23").map((f) => f.field)).toEqual(["teacher"]);
    expect(next.cells["23"].room).toBe("118");
    expect(flagsAt(edit(next, "23", { teacher: "T Quill" }), "23")).toEqual([]);
  });
  it("offers one correction to every class with the same mistake", () => {
    const wrong = editMany(weekB, classesOf(weekB, "english"), { teacher: "M Ashy" });
    const fixed = edit(wrong, "11", { teacher: "M Ashby" });
    const others = sameAs(fixed, "11", "teacher", "M Ashy");
    expect(others).toHaveLength(classesOf(weekB, "english").length - 1);
    expect(editMany(fixed, others, { teacher: "M Ashby" }).cells).toEqual(weekB.cells);
    expect(sameAs(wrong, "11", "teacher", "M Ashy")).toEqual([]);
  });
});

describe("filling in", () => {
  it("remembers a subject's teacher and room from the last time", () => {
    const { week: started, id } = add(EMPTY, "  English ");
    let week = started;
    expect(id).toBe("english");
    week = put(week, "11", id);
    expect(week.cells["11"]).toEqual({ subjectId: "english", teacher: null, room: null });
    week = edit(week, "11", { teacher: "M Ashby", room: "207" });
    week = put(week, "22", id);
    expect(week.cells["22"]).toEqual({ subjectId: "english", teacher: "M Ashby", room: "207" });
  });
  it("goes with the usual teacher and room when nothing's been touched", () => {
    expect(detailsFor(read, "mathematics")).toEqual({ teacher: "T Quill", room: "204" });
    expect(detailsFor(edit(read, "12", { room: "Library" }), "mathematics").room).toBe("Library");
  });
  it("changes every class that has the subject's usual room, and leaves one that was given its own", () => {
    const own = put(put(add(EMPTY, "Art").week, "11", "art", { teacher: null, room: "101" }), "12", "art", { teacher: null, room: "Hall" });
    const first = { ...own, last: { art: { teacher: null, room: "101" } } };
    const next = editSubjectDetails(first, "art", { room: "103", teacher: "S Larkin" });
    expect(next.cells["11"]).toEqual({ subjectId: "art", teacher: "S Larkin", room: "103" });
    expect(next.cells["12"]).toEqual({ subjectId: "art", teacher: "S Larkin", room: "Hall" });
  });
  it("finds a subject they already have, however it's typed", () => {
    const { week, id } = add(EMPTY, "design & technology", full.subjects);
    expect(id).toBe("design-technology");
    expect(week.subjects[0]).toBe(full.subjects.find((s) => s.id === "design-technology"));
    expect(add(week, "Design & Technology").week).toBe(week);
    expect(addSubject(week, "   ")).toBeNull();
  });
  it("gives new subjects colours and short names of their own", () => {
    const week = ["English", "Mathematics", "Science", "PDHPE", "Geography", "History", "Sport", "Music", "French"].reduce((w, name) => add(w, name).week, EMPTY);
    expect(new Set(week.subjects.map((s) => s.colour)).size).toBe(9);
    expect(new Set(week.subjects.map((s) => s.short)).size).toBe(9);
  });
});

describe("moving", () => {
  it("moves into an empty slot, and swaps with a full one", () => {
    const gap = clear(weekB, "12");
    expect(move(gap, "11", "12").cells["12"]).toEqual(weekB.cells["11"]);
    expect(move(gap, "11", "12").cells["11"]).toBeUndefined();
    const swapped = move(weekB, "11", "12");
    expect([swapped.cells["11"], swapped.cells["12"]]).toEqual([weekB.cells["12"], weekB.cells["11"]]);
    expect(move(weekB, "11", "11")).toBe(weekB);
  });
  it("answers doubts about when, and takes the others along", () => {
    const doubtful = { ...read, flags: [...read.flags, { key: "23", field: "slot" as const, message: "Check when this is." }] };
    const next = move(doubtful, "23", "24");
    expect(flagsAt(next, "23")).toEqual([]);
    expect(flagsAt(next, "24").map((f) => f.field)).toEqual(["teacher", "room"]);
  });
});

describe("subjects", () => {
  it("renames everywhere, and keeps the id so the other week's screenshot still finds it", () => {
    const { week, id } = rename(read, "mathematics", "Maths", full.subjects);
    expect(id).toBe("mathematics");
    expect(week.subjects.find((s) => s.id === id)).toMatchObject({ name: "Maths", colour: 0 });
  });
  it("takes the right id when a misread letter is corrected", () => {
    const { week, id } = add(EMPTY, "Geogrophy");
    const fixed = rename(put(week, "11", id, { teacher: "P Venn", room: null }), id, "Geography");
    expect(fixed.id).toBe("geography");
    expect(fixed.week.cells["11"].subjectId).toBe("geography");
    // Not for one that's saved, or the other week would lose it.
    expect(rename(put(week, "11", id), id, "Geography", week.subjects).id).toBe("geogrophy");
  });
  it("joins two when one's given the other's name", () => {
    const { week, id } = rename(read, "visual-arts", "geography");
    expect(id).toBe("geography");
    expect(classesOf(week, "geography")).toHaveLength(classesOf(read, "geography").length + classesOf(read, "visual-arts").length);
    expect(week.subjects.some((s) => s.id === "visual-arts")).toBe(false);
  });
  it("takes its classes when it goes", () => {
    const week = removeSubject(read, "mathematics");
    expect(countClasses(week)).toBe(26);
    expect(flaggedKeys(week, schedule)).toEqual(["41"]);
  });
});

describe("undo", () => {
  it("goes back and forward, and a new change ends the way forward", () => {
    let h = record(startHistory(weekB), clear(weekB, "11"));
    h = record(h, clear(h.now, "12"));
    expect(countClasses(undo(undo(h)).now)).toBe(30);
    expect(redo(undo(h)).now).toBe(h.now);
    expect(record(undo(h), clear(weekB, "55")).future).toEqual([]);
    expect(undo(startHistory(weekB)).now).toBe(weekB);
  });
  it("takes back a word at once, not a letter at a time", () => {
    let h = startHistory(weekB);
    for (const teacher of ["A", "A B", "A Bee"]) h = record(h, edit(h.now, "11", { teacher }), "11-teacher");
    expect(h.past).toHaveLength(1);
    h = record(h, edit(h.now, "11", { room: "1" }), "11-room");
    expect(undo(h).now.cells["11"].teacher).toBe("A Bee");
    expect(record(h, h.now)).toBe(h);
  });
});

describe("saving", () => {
  it("puts one week in and leaves the other exactly as it was", () => {
    const saved = applyWeek(full, "B", clear(read, "11"), schedule, year)!;
    expect(saved.lessons.filter((l) => l.week === "A")).toEqual(full.lessons.filter((l) => l.week === "A"));
    expect(saved.lessons.filter((l) => l.week === "B")).toHaveLength(29);
    expect(timetableSchema.safeParse(saved).success).toBe(true);
  });
  it("keeps names and colours changed here, in both weeks, and otherwise the ones already saved", () => {
    const fromPicture = { ...read, subjects: read.subjects.map((s) => (s.id === "science" ? { ...s, colour: 0 } : s)) };
    const changed = recolour(rename(fromPicture, "english", "English Extension", full.subjects).week, "english", 5);
    const saved = applyWeek(full, "B", changed, schedule, year)!;
    expect(saved.subjects.find((s) => s.id === "english")).toMatchObject({ name: "English Extension", colour: 5 });
    expect(saved.subjects.find((s) => s.id === "science")!.colour).toBe(6);
  });
  it("starts again when what's there is from another year", () => {
    const saved = applyWeek(sampleTimetable(2025), "A", read, schedule, year)!;
    expect(saved.schoolYear).toBe(2026);
    expect(new Set(saved.lessons.map((l) => l.week))).toEqual(new Set(["A"]));
  });
  it("tidies what was typed and leaves out subjects that aren't used", () => {
    let { week } = add(add(EMPTY, "Music").week, "Drama");
    week = put(week, "11", "music", { teacher: "  J   Lee ", room: "  " });
    const saved = applyWeek(null, "A", week, schedule, year)!;
    expect(saved.lessons).toEqual([{ week: "A", weekday: 1, slotId: "1", subjectId: "music", teacher: "J Lee", room: null }]);
    expect(saved.subjects.map((s) => s.id)).toEqual(["music"]);
    expect(timetableSchema.safeParse(saved).success).toBe(true);
  });
  it("is nothing at all once the last class is gone", () => {
    expect(applyWeek(null, "A", EMPTY, schedule, year)).toBeNull();
    expect(applyWeek(full, "A", EMPTY, schedule, year)!.lessons).toHaveLength(30);
  });
});

describe("a period the school has taken away", () => {
  const fewer = { ...schedule, slots: schedule.slots.filter((s) => s.id !== "5") };
  const gone = (t: typeof full) => t.lessons.filter((l) => l.week === "B" && l.slotId === "5");

  it("isn't shown or counted", () => {
    const week = fromTimetable(full, "B", fewer);
    expect(countClasses(week)).toBe(25);
    expect(countClasses(fitTo(weekB, fewer))).toBe(25);
    expect(flaggedKeys(fitTo({ ...weekB, flags: [{ key: "15", field: "room", message: "" }, { key: "11", field: "room", message: "" }] }, fewer), fewer)).toEqual(["11"]);
    expect(toLessons(weekB, fewer).some((l) => l.slotId === "5")).toBe(false);
    const only = { ...full, lessons: gone(full) };
    expect([hasClasses(only, "B", schedule), hasClasses(only, "B", fewer), hasClasses(null, "B", fewer)]).toEqual([true, false, false]);
  });
  it("keeps its classes when the week's changed, even one whose subject has gone from the rest of it", () => {
    const week = removeSubject(edit(fromTimetable(full, "B", fewer), "11", { room: "999" }), "geography");
    const saved = applyWeek(full, "B", week, fewer, year)!;
    expect(gone(saved)).toEqual(gone(full));
    expect(saved.lessons.find((l) => l.week === "B" && l.weekday === 1 && l.slotId === "1")!.room).toBe("999");
    expect(timetableSchema.safeParse(saved).success).toBe(true);
  });
  it("doesn't come along when the week's copied, or stay when a new picture takes its place", () => {
    const onlyB = { ...full, lessons: full.lessons.filter((l) => l.week === "B") };
    const copied = applyWeek(onlyB, "A", fromTimetable(onlyB, "B", fewer), fewer, year)!;
    expect(copied.lessons.filter((l) => l.week === "A" && l.slotId === "5")).toEqual([]);
    expect(gone(copied)).toEqual(gone(full));
    expect(gone(applyWeek(full, "B", fitTo(read, fewer), fewer, year, { replacing: true })!)).toEqual([]);
  });
  it("goes with the rest when the week's emptied", () => {
    const saved = applyWeek(full, "B", { ...EMPTY, subjects: full.subjects }, fewer, year)!;
    expect(saved.lessons.every((l) => l.week === "A")).toBe(true);
  });
});

describe("subjects the school teaches", () => {
  const add = (names: string[]) => names.reduce((week, name) => addSubject(week, name, [], 9)!.week, EMPTY);
  const colours = (names: string[]) => Object.fromEntries(add(names).subjects.map((s) => [s.name, s.colour]));

  it("look the same whichever order they're added in", () => {
    expect(colours(["Commerce", "Latin", "Drama", "Mathematics", "PDHPE"])).toMatchObject({ Mathematics: 0, PDHPE: 4 });
    expect(new Set(Object.values(colours(["Commerce", "Latin", "Drama", "Mathematics", "PDHPE", "English", "Science", "Geography"]))).size).toBe(8);
  });
  it("can be called something else and still be found by a screenshot", () => {
    const [maths] = add(["Maths"]).subjects;
    expect(maths).toMatchObject({ id: "mathematics", name: "Maths", colour: 0 });
    expect(add(["Maths", "Mathematics"]).subjects).toHaveLength(1);
  });
});
