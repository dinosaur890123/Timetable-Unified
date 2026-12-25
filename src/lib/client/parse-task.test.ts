import { describe, expect, it } from "vitest";
import type { Task } from "@/lib/api/contract";
import { sghs } from "@/lib/schools/sghs";
import { resolveDay, type Context } from "@/lib/timetable/engine";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import type { Timetable } from "@/lib/timetable/types";
import { toBlocks } from "./day";
import { nextLessonOf, parseTask } from "./parse-task";
import { dayAsked, search } from "./search";
import { doneTasks, dueStart, groupTasks, isOverdue, tasksOn } from "./tasks";

const context: Context = { school: sghs.defaults, timetable: sampleTimetable(2026), yearGroup: 9 };
const now = { date: "2026-05-11", minutes: 561 }; // Monday 9:21, in a B week, in English
const read = (text: string, ignore?: Parameters<typeof parseTask>[3]) => {
  const { title, subject, due, dueSlotId } = parseTask(text, context, now, ignore);
  return [title, subject?.name ?? null, due, dueSlotId];
};

describe("parseTask", () => {
  it.each([
    ["maths worksheet fri", ["Worksheet", "Mathematics", "2026-05-15", "5"]],
    ["worksheet for maths by friday", ["Worksheet", "Mathematics", "2026-05-15", "5"]],
    ["read chapter 9 english thurs", ["Read chapter 9", "English", "2026-05-14", "2"]],
    ["Science: finish lab report tomorrow", ["Finish lab report", "Science", "2026-05-12", "4"]],
    ["art diary next lesson", ["Diary", "Visual Arts", "2026-05-11", "4"]],
    ["pe gear next pe", ["Gear", "PDHPE", "2026-05-12", "2"]],
    ["d&t folio 22/5", ["Folio", "Design & Technology", "2026-05-22", null]],
    ["geo map due 3 june", ["Map", "Geography", "2026-06-03", "5"]],
    ["return camp form next week", ["Return camp form", null, "2026-05-18", null]],
    ["english essay next friday", ["Essay", "English", "2026-05-22", "1"]],
    ["bring hat today", ["Bring hat", null, "2026-05-11", null]],
    ["maths", ["Mathematics homework", "Mathematics", null, null]],
    ["call grandma", ["Call grandma", null, null, null]],
    ["  ", ["", null, null, null]],
  ])("reads %s", (text, expected) => expect(read(text)).toEqual(expected));

  it("keeps a subject's name when it's in the middle of a sentence", () => {
    expect(read("finish the english essay by thursday")).toEqual(["Finish the english essay", "English", "2026-05-14", "2"]);
  });
  it("doesn't find days or subjects inside other words", () => {
    expect(read("buy sunscreen and a satin ribbon")).toEqual(["Buy sunscreen and a satin ribbon", null, null, null]);
    expect(read("start scrapbook")).toEqual(["Start scrapbook", null, null, null]);
    expect(read("exercise 7/14 questions")).toEqual(["Exercise 7/14 questions", null, null, null]);
  });
  it("means today's weekday a week from now", () => expect(read("hat mon")[2]).toBe("2026-05-18"));
  it("puts early dates typed late in the year into the next one", () => {
    expect(parseTask("form 3 feb", context, { date: "2026-12-25", minutes: 0 }).due).toBe("2027-02-03");
    expect(parseTask("form 31 feb", context, now).due).toBeNull();
  });
  it("puts words back when it's told to", () => {
    expect(read("english muffins fri", ["subject"])).toEqual(["English muffins", null, "2026-05-15", null]);
    expect(read("maths worksheet fri", ["due"])).toEqual(["Worksheet fri", "Mathematics", null, null]);
  });
  it("skips a class that's already started when finding the next one", () => {
    expect(nextLessonOf(context, "english", now)).toMatchObject({ date: "2026-05-13", slotId: "1" });
    expect(nextLessonOf(context, "english", { date: "2026-05-11", minutes: 500 })).toMatchObject({ date: "2026-05-11" });
    expect(nextLessonOf(context, "latin", now)).toBeNull();
  });
});

const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, title: id, notes: "", subjectId: null, due: null, dueSlotId: null, doneAt: null, createdAt: "2026-05-01T00:00:00Z", updatedAt: "2026-05-01T00:00:00Z", ...extra });

describe("the list", () => {
  const tasks = [
    task("late", { due: "2026-05-10" }), task("p4", { due: "2026-05-11", dueSlotId: "4" }), task("anytime", { due: "2026-05-11" }), task("p2", { due: "2026-05-11", dueSlotId: "2" }),
    task("tomorrow", { due: "2026-05-12" }), task("sunday", { due: "2026-05-17" }), task("next", { due: "2026-05-18" }), task("june", { due: "2026-06-18" }), task("whenever"),
    task("done", { doneAt: "2026-05-10T00:00:00Z", due: "2026-05-11" }),
  ];
  it("groups by when, in the order of the day", () => {
    const groups = groupTasks(tasks, now.date, new Set(), (t) => dueStart(context, t));
    expect(groups.map((g) => [g.id, g.tasks.map((t) => t.id)])).toEqual([
      ["overdue", ["late"]], ["today", ["p2", "p4", "anytime"]], ["tomorrow", ["tomorrow"]], ["week", ["sunday"]], ["next-week", ["next"]], ["later", ["june"]], ["someday", ["whenever"]],
    ]);
    expect(doneTasks(tasks).map((t) => t.id)).toEqual(["done"]);
  });
  it("holds something just finished where it was", () => {
    expect(groupTasks(tasks, now.date, new Set(["done"]))[1].tasks).toHaveLength(4);
    expect(doneTasks(tasks, new Set(["done"]))).toHaveLength(0);
  });
  it("ties tasks to classes on the day", () => {
    const slots = resolveDay(context, now.date).slots.filter((s) => s.id === "2");
    const { bySlot, loose } = tasksOn(tasks, now.date, slots);
    expect([bySlot.get("2")?.length, loose.map((t) => t.id)]).toEqual([1, ["p4", "anytime", "done"]]);
  });
  it("only puts a task under a class in its own subject", () => {
    // Monday 11 May, week B: English, Mathematics, Science, Visual Arts, Textiles.
    const under = (extra: Partial<Task>, use: Context = context) => {
      const { bySlot, loose } = tasksOn([task("t", { due: now.date, ...extra })], now.date, toBlocks(resolveDay(use, now.date).slots));
      return loose.length ? "that day" : [...bySlot.keys()][0];
    };
    expect(under({ subjectId: "mathematics", dueSlotId: "2" })).toBe("2");
    expect(under({ subjectId: "mathematics", dueSlotId: "4" }), "the slot has something else in it").toBe("2");
    expect(under({ subjectId: "mathematics" }), "no slot, but the subject is on").toBe("2");
    expect(under({ subjectId: "geography", dueSlotId: "2" }), "no lesson that day").toBe("that day");
    expect(under({ dueSlotId: "2" }), "no subject to disagree with").toBe("2");
    expect(under({})).toBe("that day");

    // A new timetable, with Mathematics moved to period 5 and Geography gone. Then one where the week isn't there at all.
    const { timetable } = context as { timetable: Timetable };
    const moved: Context = { ...context, timetable: { ...timetable, lessons: timetable.lessons.map((l) => (l.week === "B" && l.weekday === 1 ? { ...l, subjectId: { "2": "textiles-technology", "5": "mathematics" }[l.slotId] ?? l.subjectId } : l)) } };
    expect(under({ subjectId: "mathematics", dueSlotId: "2" }, moved)).toBe("5");
    expect(under({ subjectId: "mathematics", dueSlotId: "2" }, { ...context, timetable: null })).toBe("that day");
    expect(under({ subjectId: "mathematics", dueSlotId: "2" }, { ...context, flipWeeks: true })).toBe("4");
    const late = task("t", { due: now.date, subjectId: "mathematics", dueSlotId: "2" });
    expect([dueStart(context, late), dueStart(moved, late), dueStart({ ...context, timetable: null }, late)]).toEqual([600, 860, null]);
    expect(isOverdue(moved, late, { ...now, minutes: 700 })).toBe(false);
  });
  it("finds a double by either of its slots", () => {
    const thursday = toBlocks(resolveDay(context, "2026-05-14").slots); // sport runs over Hive and period 5
    for (const dueSlotId of ["HR", "5"]) expect(tasksOn([task("t", { due: "2026-05-14", subjectId: "sport", dueSlotId })], "2026-05-14", thursday).bySlot.get("HR")).toHaveLength(1);
  });
  it("knows when something's late", () => {
    expect(isOverdue(context, tasks[1], now)).toBe(false);
    expect(isOverdue(context, tasks[1], { ...now, minutes: 800 })).toBe(true);
    expect(isOverdue(context, tasks[2], { ...now, minutes: 1400 })).toBe(false);
  });
});

describe("search", () => {
  const find = (query: string) => search(query, { context, tasks: [task("Camp form")], now, clock24: false, places: [{ href: "/week", label: "Week" }], actions: [{ id: "theme", label: "Use the light theme", words: "dark mode" }] });
  it("answers what's on a day", () => {
    const [day] = find("what's on Thursday?");
    expect(day.title).toBe("Thursday 14 May, week 4B");
    expect(day.results.map((r) => r.label)).toEqual(["Science", "English", "Textiles Technology", "Geography", "Sport"]);
    expect(day.results[0].detail).toBe("8:55, room 217, R Fenwick");
    expect(find("sunday")[0].results[0].label).toBe("No school");
    expect([dayAsked("tomorrow", now.date), dayAsked("next mon", now.date), dayAsked("maths", now.date)]).toEqual(["2026-05-12", "2026-05-18", null]);
  });
  it("finds subjects by name, nickname, teacher and room", () => {
    for (const query of ["maths", "quill", "204", "where's maths"]) expect(find(query)[0].results.map((r) => r.label), query).toContain("Mathematics");
    expect(find("science")[0].results[0].detail).toBe("R Fenwick, room 217, next today at 11:20");
  });
  it("finds pages, actions and tasks, and offers to add one", () => {
    expect(find("").map((g) => g.title)).toEqual(["Go to", "Do"]);
    expect(find("dark")[0].results[0]).toMatchObject({ kind: "action", action: "theme" });
    expect(find("camp").flatMap((g) => g.results.map((r) => r.kind))).toEqual(["task", "add-task"]);
    expect(find("add task maths sheet fri").at(-1)?.results[0]).toMatchObject({ kind: "add-task", label: "Sheet", detail: "Mathematics, Friday" });
  });
});
