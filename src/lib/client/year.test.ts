import { describe, expect, it } from "vitest";
import { sghs } from "@/lib/schools/sghs";
import { mergeWeek, moveToYear } from "@/lib/timetable/engine";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import type { SchoolData } from "@/lib/timetable/types";
import { classesWithoutPeriod, yearPatch, yearToAsk } from "./year";

const [nine] = sghs.defaults.schedules;
const withTen = (slots = nine.slots): SchoolData => ({ ...sghs.defaults, schedules: [nine, { ...nine, id: "ten", yearGroups: [10], slots }] });
type Known = Parameters<typeof yearToAsk>[0];
const student = (yearGroup: number | null, yearCheckedFor: number | null = null, school = withTen()): Known =>
  ({ school, timetable: sampleTimetable(2027), user: { yearGroup, prefs: { yearCheckedFor } } }) as unknown as Known;

describe("asking which year someone's in", () => {
  it("happens once for each school year, from the holidays before it", () => {
    expect(yearToAsk(student(9, 2026), "2026-12-17")).toBeNull();
    expect(yearToAsk(student(9, 2026), "2026-12-18")).toEqual({ next: 10, schoolYear: 2027 });
    expect(yearToAsk(student(9, 2027), "2027-02-03")).toBeNull();
    expect(yearToAsk(student(9), "2027-02-03")).toEqual({ next: 10, schoolYear: 2027 });
  });
  it("doesn't count an answer given when there was only one to give", () => {
    expect(yearPatch(sghs.defaults, 9, "2026-12-26")).toEqual({ yearGroup: 9 });
    expect(yearPatch(withTen(), 9, "2026-12-26")).toEqual({ yearGroup: 9, prefs: { yearCheckedFor: 2027 } });
  });
  it("waits until the next year is open, and never goes past Year 12", () => {
    expect(yearToAsk(student(9, null, sghs.defaults), "2027-02-03")).toBeNull();
    expect(yearToAsk(student(10), "2027-02-03")).toBeNull();
    expect(yearToAsk(student(12), "2027-02-03")).toBeNull();
    expect(yearToAsk(student(null), "2027-02-03")).toBeNull();
  });
});

describe("moving up a year", () => {
  it("keeps both weeks, and the next one added only replaces its own", () => {
    const moved = moveToYear(sampleTimetable(2027), 10, 2027)!;
    expect(moved).toEqual({ ...sampleTimetable(2027), yearGroup: 10 });
    const added = mergeWeek(moved, "A", { subjects: [], lessons: [] }, { yearGroup: 10, schoolYear: 2027 });
    expect(added.lessons.filter((l) => l.week === "B")).toHaveLength(30);
  });
  it("leaves an old timetable as it was", () => {
    expect(moveToYear(sampleTimetable(2026), 10, 2027)?.yearGroup).toBe(9);
    expect(moveToYear(null, 10, 2027)).toBeNull();
  });
  it("counts what won't have a period", () => {
    expect(classesWithoutPeriod(student(9), 10, "2027-02-03")).toBe(0);
    expect(classesWithoutPeriod(student(9, null, withTen(nine.slots.filter((s) => s.id !== "5"))), 10, "2027-02-03")).toBe(10);
  });
});
