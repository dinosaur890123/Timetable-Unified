import { describe, expect, it } from "vitest";
import { sghs } from "@/lib/schools/sghs";
import { changesAsText, describeChanges, joinDays, sayRange, sayTimes } from "./changes";
import type { BellSlot, SchoolData } from "./types";

const base = sghs.defaults;
const edit = (change: (school: SchoolData) => void) => {
  const next = structuredClone(base);
  change(next);
  return describeChanges(base, next);
};
const slot = (school: SchoolData, id: string) => school.schedules[0].slots.find((s) => s.id === id)!;

describe("bells", () => {
  it("says nothing when nothing changed, whatever order the keys are in", () => {
    expect(describeChanges(base, structuredClone(base))).toEqual([]);
    expect(edit((s) => { s.days = [...s.days].reverse(); })).toEqual([]);
  });

  it("says which bell moved, and from when", () => {
    expect(edit((s) => { slot(s, "1").start = "09:00"; })).toEqual([{ about: "Year 9’s bells", lines: ["Period 1 is 9:00 to 9:55 am, instead of 8:55 to 9:55 am"] }]);
    expect(edit((s) => { slot(s, "2").end = "12:00"; slot(s, "2").label = "Double"; })[0].lines).toEqual(["Period 2 is now called Double", "Double is 10:00 am to 12:00 pm, instead of 10:00 to 11:00 am"]);
  });

  it("sums up a whole day moving instead of listing every bell", () => {
    const moved = (by: number) => edit((s) => {
      const add = (t: string) => { const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + by; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
      s.schedules[0].slots = s.schedules[0].slots.map((x) => ({ ...x, start: add(x.start), end: add(x.end) }));
    });
    expect(moved(10)[0].lines).toEqual(["Every bell is 10 minutes later, so the day runs 9:05 am to 3:30 pm"]);
    expect(moved(-1)[0].lines).toEqual(["Every bell is 1 minute earlier, so the day runs 8:54 am to 3:19 pm"]);
  });

  it("tells adding, removing and changing a code apart", () => {
    const assembly: BellSlot = { id: "AS", label: "Assembly", kind: "class", start: "16:25", end: "16:45" };
    expect(edit((s) => { s.schedules[0].slots.push(assembly); })[0].lines).toEqual(["Assembly is added, 4:25 to 4:45 pm"]);
    expect(edit((s) => { s.schedules[0].slots.pop(); })[0].lines).toEqual(["Period 6 is removed"]);
    expect(edit((s) => { slot(s, "5").id = "P5"; })[0].lines).toEqual(["Period 5’s code is P5, instead of 5"]);
    expect(edit((s) => { slot(s, "0").optional = undefined; slot(s, "HR").kind = "class"; })[0].lines).toEqual(["Period 0 shows for everyone", "Hive counts as a period"]);
  });

  it("says when a year opens, moves or closes", () => {
    const ten = { ...structuredClone(base.schedules[0]), id: "year-10", name: "Year 10", yearGroups: [10] };
    expect(edit((s) => { s.schedules.push(ten); })).toEqual([{ about: "Year 10’s bells", lines: ["Year 10 opens, so those students can sign up", "The day runs 8:55 am to 3:20 pm, 5 periods"] }]);
    expect(edit((s) => { s.schedules[0].yearGroups = [9, 10, 11]; })[0]).toEqual({ about: "Years 9, 10 and 11’s bells", lines: ["Years 10 and 11 open, so those students can sign up"] });
    expect(edit((s) => { s.schedules = []; })).toEqual([{ about: "Year 9’s bells", lines: ["Removed"] }, { about: "Year 9", lines: ["Closes. It has no bells any more"] }]);
    expect(edit((s) => { s.schedules.push({ ...ten, yearGroups: [], name: "Early finish" }); })).toEqual([{ about: "“Early finish” bells", lines: ["New, for one-off days: 8:55 am to 3:20 pm, 5 periods"] }]);
  });
});

describe("terms", () => {
  it("says what a change does to the letters", () => {
    expect(edit((s) => { s.terms[4].weekOneLetter = "B"; })).toEqual([{ about: "Term 1 2027", lines: ["A and B weeks swap over, so it starts on week A"] }]);
    expect(edit((s) => { s.terms[4].weekOne = "2027-02-01"; })[0].lines).toEqual(["Week 1 is the week of Monday 1 February, instead of Monday 25 January", "A and B weeks swap over, so it starts on week A"]);
    // Moving week 1 by a week and changing its letter leaves every day as it was.
    expect(edit((s) => { s.terms[4].weekOne = "2027-02-01"; s.terms[4].weekOneLetter = "B"; })[0].lines).toEqual(["Week 1 is the week of Monday 1 February, instead of Monday 25 January", "Week 1 is B"]);
    expect(edit((s) => { s.terms[4].letterChecked = true; })[0].lines).toEqual(["Checked: it starts on week B"]);
  });

  it("covers dates, new terms and old ones going", () => {
    expect(edit((s) => { s.terms[4].start = "2027-02-02"; s.terms[4].end = "2027-04-08"; })[0].lines).toEqual(["Starts Tuesday 2 February, instead of Wednesday 3 February", "Ends Thursday 8 April, instead of Friday 9 April"]);
    expect(edit((s) => { s.terms.push({ id: "2028-1", name: "Term 1", start: "2028-02-01", end: "2028-04-07", weekOne: "2028-01-31", weekOneLetter: "A" }); s.terms.shift(); })).toEqual([
      { about: "Term 1 2028", lines: ["Added, Tuesday 1 February to Friday 7 April, starting on week A"] },
      { about: "Term 1 2026", lines: ["Removed"] },
    ]);
  });
});

describe("one-off days", () => {
  const off = (date: string, label = "Exams") => ({ date, type: "off" as const, label });

  it("joins the same thing on school days in a row, across a weekend", () => {
    const days = [off("2027-05-13"), off("2027-05-14"), off("2027-05-17"), off("2027-05-19"), off("2027-05-14", "Other")];
    expect(joinDays(days).map(({ from, to, day }) => [from, to, day.label])).toEqual([["2027-05-13", "2027-05-17", "Exams"], ["2027-05-14", "2027-05-14", "Other"], ["2027-05-19", "2027-05-19", "Exams"]]);
    expect(sayRange({ from: "2027-05-13", to: "2027-05-17" })).toBe("Thursday 13 to Monday 17 May");
    expect(sayRange({ from: "2027-05-31", to: "2027-06-04" })).toBe("Monday 31 May to Friday 4 June");
  });

  it("says what's new, what's gone and what it was before", () => {
    expect(edit((s) => { s.days.push({ ...off("2027-05-05", "Staff day"), yearGroups: [9] }); })).toEqual([{ about: "Wednesday 5 May", lines: ["No school, for Year 9: Staff day"] }]);
    expect(edit((s) => { s.days = s.days.filter((d) => d.date !== "2027-06-14"); })).toEqual([{ about: "Monday 14 June", lines: ["Removed: No school: King's Birthday"] }]);
    expect(edit((s) => { s.days[3] = { date: "2027-06-14", type: "bells", label: "Early finish", scheduleId: "sghs-year-9" }; })).toEqual([
      { about: "Monday 14 June", lines: ["Early finish: 8:55 am to 3:20 pm (“Year 9” bells)", "It was: No school: King's Birthday"] },
    ]);
  });
});

it("says a one-off day and the bells made for it as one thing", () => {
  const early = { ...structuredClone(base.schedules[0]), id: "early", name: "Early finish, 1:25 pm", yearGroups: [], slots: base.schedules[0].slots.slice(0, 6) };
  const day = { date: "2027-05-05", type: "bells" as const, label: "Early finish", scheduleId: "early" };
  expect(edit((s) => { s.schedules.push(early); s.days.push(day); })).toEqual([{ about: "Wednesday 5 May", lines: ["Early finish: 8:55 am to 1:25 pm, instead of 8:55 am to 3:20 pm"] }]);
  // Once they're saved, changing those bells is news of its own.
  const saved = structuredClone(base);
  saved.schedules.push(early);
  saved.days.push(day);
  const next = structuredClone(saved);
  next.schedules[1].slots[1].start = "09:00";
  expect(describeChanges(saved, next)).toEqual([{ about: "“Early finish, 1:25 pm” bells", lines: ["Period 1 is 9:00 to 9:55 am, instead of 8:55 to 9:55 am"] }]);
});

it("keeps the log to a sensible length without cutting a sentence in half", () => {
  const changes = Array.from({ length: 30 }, (_, i) => ({ about: `Day ${i}`, lines: ["No school: something with quite a long name"] }));
  const text = changesAsText(changes);
  expect(text.length).toBeLessThanOrEqual(500);
  const lines = text.split("\n");
  expect(lines.at(-1)).toBe(`And ${30 - (lines.length - 1)} more`);
  expect(changesAsText([{ about: "x", lines: ["y".repeat(900)] }]).length).toBeLessThanOrEqual(500);
  expect(changesAsText([])).toBe("");
});

it("only says am or pm twice when it changes", () => {
  expect(sayTimes("08:55", "09:55")).toBe("8:55 to 9:55 am");
  expect(sayTimes("11:20", "12:20")).toBe("11:20 am to 12:20 pm");
});
