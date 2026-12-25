import { describe, expect, it } from "vitest";
import type { SchoolUsage } from "@/lib/api/contract";
import { sghs } from "@/lib/schools/sghs";
import type { SchoolData } from "@/lib/timetable/types";
import { dayDoubt, effects, mergeSchools, nextDayBack, nextTerm, onDay, schoolProblems, settleLetter, termDoubts, termProblems, termWeeks, usualBells, weekdaysBetween, weekNow, weekOneChoices } from "./school";

const base = sghs.defaults;
const edit = (change: (school: SchoolData) => void) => {
  const next = structuredClone(base);
  change(next);
  return next;
};
const usage: SchoolUsage = {
  years: [{ yearGroup: 9, students: 40, timetables: 30, swapped: 3 }],
  slots: [{ yearGroup: 9, slotId: "1", students: 30 }, { yearGroup: 9, slotId: "6", students: 1 }],
};
const NOBODY: SchoolUsage = { years: [], slots: [] };
const MONDAY = { date: "2026-05-11", minutes: 9 * 60 + 20 };

describe("what stops it saving", () => {
  it("is nothing to begin with", () => expect(schoolProblems(base)).toEqual([]));

  it("names the part that's wrong", () => {
    const broken = edit((s) => {
      s.schedules[0].slots[1].end = "08:00";
      s.terms[0].end = "2026-01-01";
      s.days.push({ date: "2026-05-15", type: "bells", label: "Early finish", scheduleId: "gone" });
    });
    expect(schoolProblems(broken).map((p) => p.message)).toEqual([
      "Year 9: Period 1 ends before it starts.", "Term 1: It ends before it starts.", "Term 1: Week 1 is after the term ends.", "Early finish: choose which bells it runs to.",
    ]);
  });

  it("checks a term against the others", () => {
    const [one, two] = base.terms;
    expect(termProblems({ ...one, end: "2026-04-25" }, base.terms)).toEqual([{ field: "start", message: "It overlaps Term 2 2026." }]);
    expect(termProblems({ ...one, weekOne: "2026-01-27" }, base.terms)[0].message).toBe("Week 1 has to start on a Monday.");
    expect(termProblems({ ...one, start: "" }, base.terms)[0].message).toBe("Choose the first day.");
    expect(termDoubts(two)).toEqual([]);
    expect(termDoubts({ ...two, end: "2026-05-01" })[0]).toMatch(/^That’s 2 weeks/);
    expect(termDoubts({ ...two, weekOne: "2026-04-27" })[0]).toMatch(/after students are back/);
  });
});

describe("what a change does to people", () => {
  const said = (after: SchoolData, now = { date: "2026-05-10", minutes: 600 }) => effects(base, after, usage, now).map((e) => e.message);

  it("counts who loses a class", () => {
    expect(said(edit((s) => { s.schedules[0].slots = s.schedules[0].slots.filter((x) => x.id !== "6"); }))).toEqual(["1 student has a class in Period 6. It disappears from their timetable unless you put the code 6 back."]);
    expect(said(edit((s) => { s.schedules[0].slots[1].id = "P1"; }))[0]).toMatch(/^30 students have a class in Period 1/);
    // Nobody has anything in period 0.
    expect(said(edit((s) => { s.schedules[0].slots.shift(); }))).toEqual([]);
  });

  it("speaks up about closing a year, and about people who've already swapped", () => {
    expect(said(edit((s) => { s.schedules = []; }))[0]).toBe("40 students in Year 9 will have no bells, so their days will be blank.");
    const swapped = edit((s) => { s.terms[1].weekOneLetter = "B"; });
    expect(said(swapped)[0]).toMatch(/^3 students have already swapped/);
    expect(effects(base, swapped, NOBODY, { date: "2026-05-10", minutes: 0 })).toEqual([]);
    // The term's over, so it can't matter to anyone.
    expect(said(edit((s) => { s.terms[0].weekOneLetter = "B"; }))).toEqual([]);
  });

  it("knows when it's changing a day that's under way", () => {
    const later = edit((s) => { s.schedules[0].slots[1].start = "09:00"; });
    expect(said(later, MONDAY)).toEqual(["This changes today, and students are using it right now."]);
    expect(said(later, { ...MONDAY, minutes: 17 * 60 })).toEqual([]);
    expect(said(edit((s) => { s.days.push({ date: "2026-05-12", type: "off", label: "Strike" }); }), MONDAY)).toEqual([]);
  });

  it("notices a day nobody would see", () => {
    expect(dayDoubt({ date: "2026-05-16", type: "note", label: "Fete" }, base)).toMatch(/weekend/);
    expect(dayDoubt({ date: "2026-07-10", type: "note", label: "Camp" }, base)).toMatch(/isn’t in a term/);
    expect(dayDoubt({ date: "2026-06-08", type: "bells", label: "Short day", scheduleId: "sghs-year-9" }, base)).toMatch(/King’s Birthday/);
    expect(dayDoubt({ date: "2026-06-08", type: "note", label: "Wear green" }, base)).toBeNull();
    expect(said(edit((s) => { s.days.push({ date: "2026-05-04", type: "off", label: "Staff day" }); }))).toEqual(["Monday 4 May has already been."]);
  });
});

describe("two admins at once", () => {
  it("keeps both changes when they're to different things", () => {
    const mine = edit((s) => { s.schedules[0].slots[1].start = "09:00"; s.days = s.days.filter((d) => d.date !== "2026-06-08"); });
    const theirs = edit((s) => { s.terms[4].weekOneLetter = "B"; s.days.push({ date: "2027-05-05", type: "note", label: "Photos" }); });
    const { school, clashes } = mergeSchools(base, mine, theirs);
    expect(clashes).toEqual([]);
    expect(school.schedules[0].slots[1].start).toBe("09:00");
    expect(school.terms[4].weekOneLetter).toBe("B");
    expect(school.days.map((d) => d.date)).toEqual(["2027-03-26", "2027-03-29", "2027-05-05", "2027-06-14"]);
  });

  it("keeps both when they moved different periods of the same day", () => {
    const mine = edit((s) => { s.schedules[0].slots[1].end = "09:50"; });
    const theirs = edit((s) => { s.schedules[0].slots[4].end = "12:15"; s.schedules[0].yearGroups = [9, 10]; });
    const { school, clashes } = mergeSchools(base, mine, theirs);
    expect(clashes).toEqual([]);
    expect(school.schedules[0]).toMatchObject({ yearGroups: [9, 10] });
    expect([school.schedules[0].slots[1].end, school.schedules[0].slots[4].end]).toEqual(["09:50", "12:15"]);
  });

  it("says when both changed the same thing, and keeps mine", () => {
    const mine = edit((s) => { s.schedules[0].slots[1].start = "09:00"; });
    const theirs = edit((s) => { s.schedules[0].slots[1].start = "09:05"; });
    const { school, clashes } = mergeSchools(base, mine, theirs);
    expect(clashes).toEqual(["the “Year 9” bells"]);
    expect(school.schedules[0].slots[1].start).toBe("09:00");
    expect(mergeSchools(base, mine, mine).clashes).toEqual([]);
    // A period taken out by one and moved by the other can't be settled bell by bell.
    const shorter = edit((s) => { s.schedules[0].slots.pop(); });
    expect(mergeSchools(base, mine, shorter)).toMatchObject({ clashes: ["the “Year 9” bells"], school: { schedules: [{ slots: mine.schedules[0].slots }] } });
    expect(mergeSchools(base, base, edit((s) => { s.schedules = []; })).school.schedules).toEqual([]);
  });
});

describe("terms and weeks", () => {
  it("draws a term from week 1, even before students are back", () => {
    const weeks = termWeeks(base.terms[4], base.days);
    expect(weeks[0]).toMatchObject({ monday: "2027-01-25", number: 1, letter: "A" });
    expect(weeks[1].days.map((d) => d.inTerm)).toEqual([false, false, true, true, true]);
    expect(weeks.at(-1)).toMatchObject({ monday: "2027-04-05", number: 11, letter: "A" });
    expect(weeks.flatMap((w) => w.days).filter((d) => d.mark === "off").map((d) => d.label)).toEqual(["Good Friday", "Easter Monday"]);
    expect(termWeeks({ ...base.terms[4], start: "" }, [])).toEqual([]);
  });

  it("knows which week it is, or the first one back", () => {
    expect(weekNow(base, "2026-05-11")).toMatchObject({ number: 4, letter: "B", current: true, checked: false });
    expect(weekNow(base, "2026-05-16")).toMatchObject({ date: "2026-05-18", number: 5, letter: "A", current: false });
    expect(weekNow(base, "2026-12-25")).toMatchObject({ date: "2027-02-03", number: 2, letter: "B", current: false, before: { letter: "B" } });
    expect(weekNow(base, "2028-01-01")).toBeNull();
  });

  it("settles a term from what any one of its days is", () => {
    const [, term] = base.terms;
    expect(settleLetter(term, "2026-05-11", "B")).toMatchObject({ weekOneLetter: "A", letterChecked: true });
    expect(settleLetter(term, "2026-05-11", "A")).toMatchObject({ weekOneLetter: "B", letterChecked: true });
  });

  it("offers the Mondays week 1 could be, with the one that's set", () => {
    expect(weekOneChoices(base.terms[4])).toEqual(["2027-01-18", "2027-01-25", "2027-02-01", "2027-02-08"]);
    expect(weekOneChoices({ ...base.terms[4], weekOne: "2027-03-01" })).toContain("2027-03-01");
  });

  it("guesses the next term sensibly", () => {
    const next = nextTerm(base.terms, "2027-10-01");
    expect(next).toMatchObject({ id: "2028-1", name: "Term 1" });
    expect(termProblems(next, base.terms)).toEqual([]);
    expect(termDoubts(next)).toEqual([]);
    expect(termProblems(nextTerm([], "2027-10-01"), [])).toEqual([]);
    expect(nextTerm(base.terms.slice(0, 5), "2027-01-01")).toMatchObject({ name: "Term 2", id: "2027-2" });
  });
});

it("finds the next day back, and how to say it", () => {
  expect(nextDayBack(base, "2026-05-11")).toBe("2026-05-12");
  expect(nextDayBack(base, "2026-05-15")).toBe("2026-05-18");
  expect(onDay("2026-05-12", "2026-05-11")).toBe("tomorrow");
  expect(onDay("2026-05-15", "2026-05-11")).toBe("on Friday");
  expect(onDay("2026-05-25", "2026-05-11")).toBe("on Mon 25 May");
  expect(weekdaysBetween("2026-05-14", "2026-05-19")).toEqual(["2026-05-14", "2026-05-15", "2026-05-18", "2026-05-19"]);
  expect(weekdaysBetween("2026-05-14", "2026-05-13")).toEqual([]);
  expect(usualBells(base, []).map((s) => s.id)).toEqual(["sghs-year-9"]);
});
