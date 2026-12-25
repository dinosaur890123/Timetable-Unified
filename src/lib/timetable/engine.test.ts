import { describe, expect, it } from "vitest";
import { sghs } from "../schools/sghs";
import { mergeWeek, momentAt, nextSchoolDay, resolveDay, schoolYearFor, supportedYears } from "./engine";
import { sampleTimetable } from "./fixtures";
import { formatClock, mondayOf, sydneyTime, toMinutes } from "./time";
import { schoolDataSchema, timetableSchema } from "./types";

const school = sghs.defaults;
const context = { school, timetable: sampleTimetable(2026), yearGroup: 9 };
const at = (clock: string) => toMinutes(clock);

describe("school data", () => {
  it("is valid", () => {
    expect(() => schoolDataSchema.parse(school)).not.toThrow();
    expect(() => timetableSchema.parse(sampleTimetable())).not.toThrow();
    expect(supportedYears(school)).toEqual([9]);
  });
  it("starts every term's week 1 on a Monday no later than the first day", () => {
    for (const term of school.terms) {
      expect(mondayOf(term.weekOne)).toBe(term.weekOne);
      expect(term.weekOne <= term.start).toBe(true);
    }
  });
});

describe("resolveDay", () => {
  it("knows Monday 11 May 2026 was a B week", () => {
    const day = resolveDay(context, "2026-05-11");
    expect(day).toMatchObject({ status: "school", week: "B", weekNumber: 4, altered: false, missingWeek: false });
    expect(day.slots.map((s) => s.id)).toEqual(["1", "2", "R1", "3", "4", "L1", "L2", "HR", "5"]);
    expect(day.slots[0].subject?.name).toBe("English");
  });
  it("alternates, and a student can flip it", () => {
    expect(resolveDay(context, "2026-05-18").week).toBe("A");
    expect(resolveDay({ ...context, flipWeeks: true }, "2026-05-18").week).toBe("B");
  });
  it("knows when there's no school", () => {
    expect(resolveDay(context, "2026-05-16").status).toBe("weekend");
    expect(resolveDay(context, "2026-06-08")).toMatchObject({ status: "off", label: "King's Birthday" });
    expect(resolveDay(context, "2026-12-25").status).toBe("holidays");
    expect(resolveDay(context, "2028-03-01").status).toBe("unknown");
  });
  it("shows periods 0 and 6 only to someone with a class in them", () => {
    const early = { ...context.timetable, lessons: [...context.timetable.lessons, { week: "B" as const, weekday: 1, slotId: "0", subjectId: "english" }] };
    expect(resolveDay({ ...context, timetable: early }, "2026-05-11").slots[0].id).toBe("0");
  });
  it("uses other bells on an altered day, for the right years", () => {
    const short = { id: "short", name: "Short day", yearGroups: [], slots: [{ id: "1", label: "Period 1", kind: "class" as const, start: "09:00", end: "09:30" }] };
    const altered = (yearGroups?: number[]) => ({
      ...context,
      school: { ...school, schedules: [...school.schedules, short], days: [{ date: "2026-05-11", type: "bells" as const, label: "Early finish", scheduleId: "short", yearGroups }] },
    });
    expect(resolveDay(altered(), "2026-05-11")).toMatchObject({ altered: true, label: "Early finish", slots: [{ start: 540, end: 570 }] });
    expect(resolveDay(altered([12]), "2026-05-11").altered).toBe(false);
  });
  it("says when a week hasn't been added, and never shows last year's", () => {
    const onlyA = { ...context.timetable, lessons: context.timetable.lessons.filter((l) => l.week === "A") };
    expect(resolveDay({ ...context, timetable: onlyA }, "2026-05-11").missingWeek).toBe(true);
    const next = resolveDay(context, "2027-02-03");
    expect(next.missingWeek).toBe(true);
    expect(next.slots.every((s) => !s.lesson)).toBe(true);
  });
  it("finds the next school day over the summer", () => {
    expect(nextSchoolDay(context, "2026-12-25")?.date).toBe("2027-02-03");
    expect(schoolYearFor(school, "2026-12-25")).toBe(2027);
    expect(schoolYearFor(school, "2026-12-17")).toBe(2026);
  });
});

describe("momentAt", () => {
  const { slots } = resolveDay(context, "2026-05-11");
  it("moves through the day", () => {
    expect(momentAt(slots, at("08:00"))).toMatchObject({ phase: "before", until: at("08:55") });
    expect(momentAt(slots, at("09:25"))).toMatchObject({ phase: "class", current: { id: "1" }, progress: 0.5, next: { id: "2" } });
    expect(momentAt(slots, at("09:55"))).toMatchObject({ phase: "gap", next: { id: "2" }, progress: 0 });
    expect(momentAt(slots, at("11:00"))).toMatchObject({ phase: "break", current: { id: "R1" }, nextLesson: { id: "3" } });
    expect(momentAt(slots, at("14:10")).phase).toBe("home");
    expect(momentAt(slots, at("15:20")).phase).toBe("after");
    expect(momentAt([], 600).phase).toBe("none");
  });
});

describe("mergeWeek", () => {
  it("replaces one week, keeps the other, and keeps the student's own names", () => {
    const renamed = { ...context.timetable, subjects: context.timetable.subjects.map((s) => (s.id === "english" ? { ...s, name: "English (Ashby)" } : s)) };
    const draft = { subjects: [{ id: "english", name: "English", short: "ENG", colour: 5 }], lessons: [{ weekday: 1, slotId: "1", subjectId: "english" }] };
    const merged = mergeWeek(renamed, "B", draft, { yearGroup: 9, schoolYear: 2026 });
    expect(merged.lessons.filter((l) => l.week === "B")).toHaveLength(1);
    expect(merged.lessons.filter((l) => l.week === "A")).toHaveLength(30);
    expect(merged.subjects.find((s) => s.id === "english")?.name).toBe("English (Ashby)");
    expect(() => timetableSchema.parse(merged)).not.toThrow();
  });
  it("starts again for a new year", () => {
    const merged = mergeWeek(context.timetable, "A", { subjects: [], lessons: [] }, { yearGroup: 9, schoolYear: 2027 });
    expect(merged.lessons).toHaveLength(0);
  });
});

describe("time", () => {
  it("is Sydney's, with and without daylight saving", () => {
    expect(sydneyTime(new Date("2026-05-10T23:00:00Z"))).toEqual({ date: "2026-05-11", minutes: 540 });
    expect(sydneyTime(new Date("2027-02-02T22:00:30Z"))).toEqual({ date: "2027-02-03", minutes: 540.5 });
    expect(formatClock(0)).toBe("12:00 am");
    expect(formatClock(at("12:25"))).toBe("12:25 pm");
  });
});
