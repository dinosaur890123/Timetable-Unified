import { describe, expect, it } from "vitest";
import { sghs } from "@/lib/schools/sghs";
import type { ImportIssue } from "@/lib/timetable/types";
import { buildDraft } from "@/server/import/draft";
import type { Cell } from "@/server/import/reading";
import { choicesIn } from "./issues";

const schedule = sghs.defaults.schedules[0];
const cell = (day: Cell["day"], slot: string, subject: string, teacher: string | null = null, room: string | null = null): Cell => ({ day, slot, rail: slot, time: null, subject, teacher, room, colour: "red" });
const base = [cell("mon", "1", "Mathematics", "T QUILL", "204"), cell("tue", "3", "Mathematics", "T QUILL", "204"), cell("wed", "1", "English", "M ASHBY", "207")];
/** What the server really says, so that a change to its wording shows up here. */
const issuesFrom = (...sheets: Cell[][]) =>
  buildDraft(sheets.map((cells) => ({ colour: true, sheet: { headers: [], more_weeks: false, cut_off: false, cells, unclear: [] } })), { schedule, yearGroup: 9, week: "A" }).issues;
const choices = (issues: ImportIssue[], weekday: number, slotId: string) =>
  issues.filter((i) => i.weekday === weekday && i.slotId === slotId).flatMap((i) => choicesIn({ key: "", field: i.field, message: i.message }));

describe("the answers inside what the server says", () => {
  it("offers both rooms when two looks differ", () => {
    const issues = issuesFrom([...base], [base[0], base[1], cell("wed", "1", "English", "M ASHBY", "201")], [...base]);
    expect(choices(issues, 3, "1")).toEqual([{ field: "room", value: "207" }, { field: "room", value: "201" }]);
  });
  it("offers nothing at all, when one look saw no teacher", () => {
    const issues = issuesFrom([...base], [base[0], base[1], cell("wed", "1", "English", null, "207")], [...base]);
    expect(choices(issues, 3, "1")).toEqual([{ field: "teacher", value: "M Ashby" }, { field: "teacher", value: null }]);
  });
  it("offers both subjects", () => {
    const issues = issuesFrom([...base], [base[0], base[1], cell("wed", "1", "Engineering", "M ASHBY", "207")], [...base]);
    expect(choices(issues, 3, "1")).toEqual([{ field: "subject", value: "English" }, { field: "subject", value: "Engineering" }]);
  });
  it("offers the usual spelling of a teacher and the usual room", () => {
    const issues = issuesFrom([base[0], base[1], cell("thu", "2", "Mathematics", "T QUIL", "208")]);
    expect(choices(issues, 4, "2")).toContainEqual({ field: "teacher", value: "T Quill" });
    const rooms = issuesFrom([base[0], base[1], cell("thu", "2", "Mathematics", "T QUILL", "208")]);
    expect(choices(rooms, 4, "2")).toEqual([{ field: "room", value: "208" }, { field: "room", value: "204" }]);
  });
  it("offers a class only one look saw, and the one that lost its place", () => {
    const seenOnce = issuesFrom([...base, cell("fri", "4", "Design & Technology")], [...base], [...base]);
    expect(choices(seenOnce, 5, "4")).toEqual([{ field: "subject", value: "Design & Technology" }]);
    const two = issuesFrom([...base, cell("wed", "1", "Latin")]);
    expect(choices(two, 3, "1")).toEqual([{ field: "subject", value: "English" }, { field: "subject", value: "Latin" }]);
  });
  it("offers nothing when the message has no answers in it, or only part of one", () => {
    for (const message of ["This was hard to read. Check the room.", "There's a teacher here we couldn't read.", "The room could be “A very long room name that goes on and on and…” or “12”. Check the number."]) {
      expect(choicesIn({ key: "11", field: "room", message })).toEqual([]);
    }
    expect(choicesIn({ key: "11", field: "slot", message: "The period number says Period 4 but the time says Period 5. Check when this is." })).toEqual([]);
  });
});
