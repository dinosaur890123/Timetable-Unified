import { describe, expect, it } from "vitest";
import type { AdminImport, AdminOverview, AuditEntry } from "@/lib/api/contract";
import { sghs } from "@/lib/schools/sghs";
import type { SchoolData } from "@/lib/timetable/types";
import { failureJump, mattersFor, verdict } from "./health";
import { figuresFor, reasonFor } from "./imports";
import { ago, dollars, exactly, sentenceFor, smallCents } from "./words";

const NOW = Date.parse("2026-05-11T00:00:00Z"); // 10 am on a Monday in Sydney
const TODAY = "2026-05-11";
const HOUR = 3_600_000;

const checked: SchoolData = { ...sghs.defaults, terms: sghs.defaults.terms.map((t) => ({ ...t, letterChecked: true })) };
const overview: AdminOverview = {
  users: { total: 120, newThisWeek: 20, activeToday: 60, withTimetable: 100, unconfirmedThisWeek: 1 },
  imports: { today: 2, thisMonth: 40, failedThisMonth: 2, spendCents: 20, capCents: 500, enabled: true },
  daily: [], openFeedback: 0, working: { email: true, importing: true },
};
const usage = { years: [{ yearGroup: 9, students: 120, timetables: 100, swapped: 2 }], slots: [] };
const run = (i: number, patch: Partial<AdminImport> = {}): AdminImport => ({
  id: `i${i}`, userEmail: "a@example.com", status: "ok", errorCode: null, model: "m", inputTokens: 1, outputTokens: 1, costCents: 0.4, durationMs: 7000, issues: 0, createdAt: new Date(NOW - i * HOUR).toISOString(), ...patch,
});
const matters = (patch: { overview?: Partial<AdminOverview>; school?: SchoolData; usage?: typeof usage; imports?: AdminImport[]; today?: string } = {}) =>
  mattersFor({ overview: { ...overview, ...patch.overview }, school: patch.school ?? checked, usage: patch.usage ?? usage, imports: patch.imports ?? [], now: NOW, today: patch.today ?? TODAY });
const ids = (...args: Parameters<typeof matters>) => matters(...args).map((m) => m.id);

describe("what needs someone", () => {
  it("is nothing on a good day", () => {
    expect(matters()).toEqual([]);
    expect(verdict([])).toBe("All’s well");
  });

  it("covers importing being off, used up, or nearly", () => {
    const imports = (patch: Partial<AdminOverview["imports"]>) => matters({ overview: { imports: { ...overview.imports, ...patch } } });
    expect(imports({ enabled: false })[0]).toMatchObject({ id: "paused", tone: "warn" });
    expect(imports({ spendCents: 500 })[0]).toMatchObject({ id: "cap", tone: "danger", text: "Importing has stopped, because this month’s US$5.00 is spent. It starts again on 1 June." });
    expect(imports({ spendCents: 380 })[0].text).toBe("US$3.80 of this month’s US$5.00 for importing is spent, with 21 days to go.");
    expect(imports({ spendCents: 370 })).toEqual([]);
    expect(ids({ overview: { working: { email: true, importing: false }, imports: { ...overview.imports, enabled: false } } })).toEqual(["import-key"]);
  });

  it("covers emails not getting through", () => {
    expect(ids({ overview: { working: { email: false, importing: true } } })).toEqual(["email"]);
    expect(ids({ overview: { users: { ...overview.users, unconfirmedThisWeek: 9 } } })).toEqual(["stuck"]);
    expect(ids({ overview: { users: { ...overview.users, newThisWeek: 60, unconfirmedThisWeek: 9 } } })).toEqual([]);
  });

  it("covers years without bells, but not years nobody's in", () => {
    const ten = { ...usage, years: [...usage.years, { yearGroup: 10, students: 3, timetables: 0, swapped: 0 }] };
    expect(matters({ usage: ten })[0].text).toBe("Year 10 has no bells, so 3 students see a blank day.");
    expect(ids({ school: { ...checked, schedules: [] }, usage: { years: [], slots: [] } })).toEqual(["bells"]);
  });

  it("covers term dates running out", () => {
    expect(ids({ today: "2027-10-17" })).toEqual([]);
    expect(matters({ today: "2027-10-18" })[0]).toMatchObject({ id: "terms", tone: "warn", text: "The term dates run out on Friday 17 December." });
    expect(matters({ today: "2027-12-18" })[0]).toMatchObject({ id: "terms", tone: "danger" });
  });

  it("asks about the week letter when it's close enough to matter", () => {
    const school = sghs.defaults;
    expect(matters({ school })[0].text).toBe("This week is showing as week B. That’s a guess until someone checks it.");
    expect(matters({ school, today: "2026-12-25" })[0].text).toBe("Term 1 2027 starts on week B. That’s a guess until someone checks it.");
    expect(ids({ school, today: "2026-12-18" })).toEqual([]);
    const swapped = { ...usage, years: [{ ...usage.years[0], swapped: 30 }] };
    expect(matters({ school, usage: swapped })[0].text).toMatch(/but 30 of 100 students have swapped/);
  });

  it("puts the worst first, and says how many", () => {
    const list = matters({ school: sghs.defaults, overview: { openFeedback: 2, working: { email: false, importing: true } } });
    expect(list.map((m) => m.tone)).toEqual(["danger", "warn", "info"]);
    expect(verdict(list)).toBe("Two things need you");
    expect(verdict(list.slice(1))).toBe("One thing to check");
    expect(verdict(list.slice(2))).toBe("All’s well");
    expect(verdict(list.slice(0, 1))).toBe("Something’s wrong");
  });
});

describe("a jump in failures", () => {
  const bad = { status: "failed" as const, errorCode: "timeout" };
  it("needs several in a few days, and more than usual", () => {
    const fine = Array.from({ length: 30 }, (_, i) => run(i));
    expect(failureJump(fine, NOW)).toBeNull();
    expect(failureJump(fine.map((r, i) => (i < 2 ? run(i, bad) : r)), NOW)).toBeNull();
    expect(failureJump(fine.map((r, i) => (i < 5 ? run(i, bad) : r)), NOW)).toEqual({ failed: 5, of: 10, reason: "OpenAI took too long", yours: false });
    const broke = { status: "failed" as const, errorCode: "no_credit" };
    expect(matters({ imports: fine.map((r, i) => (i < 5 ? run(i, broke) : r)) })).toMatchObject([{ id: "failing", tone: "danger", text: "5 of the last 10 imports failed, mostly because the OpenAI account is out of credit." }]);
    // It's always like this, so it isn't news.
    expect(failureJump(fine.map((r, i) => (i % 2 ? run(i, bad) : r)), NOW)).toBeNull();
    expect(failureJump(fine.map((_, i) => run(i + 200, bad)), NOW)).toBeNull();
  });
});

describe("imports", () => {
  it("add up", () => {
    const list = [run(1), run(2, { durationMs: 9000 }), run(3, { durationMs: 60_000 }), run(4, { status: "failed", errorCode: "unreadable", costCents: 0.8 })];
    expect(figuresFor(list)).toMatchObject({ count: 4, failed: 1, rate: 0.75, costCents: 0.5, seconds: 9 });
    expect(figuresFor(list).reasons).toEqual([{ reason: reasonFor("unreadable"), count: 1 }]);
    expect(figuresFor([])).toMatchObject({ count: 0, rate: 0, costCents: 0, seconds: 0, reasons: [] });
  });

  it("never show a code to anyone", () => {
    for (const code of ["not_a_timetable", "no_credit", "brand_new", "constructor", null]) expect(reasonFor(code).long).not.toMatch(/_|undefined/);
  });
});

describe("the log", () => {
  const me = "me@example.com";
  const entry = (patch: Partial<AuditEntry>): AuditEntry => ({ id: "1", actorEmail: me, action: "", target: null, detail: null, createdAt: "", ...patch });
  const says = (patch: Partial<AuditEntry>) => sentenceFor(entry(patch), me);

  it("reads as sentences", () => {
    const cases: [Partial<AuditEntry>, string][] = [
      [{ action: "user.role", target: "a@example.com", detail: "Made an admin" }, "You made a@example.com an admin"],
      [{ action: "user.role", target: "a@example.com", detail: "Made a student" }, "You took admin away from a@example.com"],
      [{ action: "user.disable", target: "a@example.com" }, "You turned off a@example.com’s account"],
      [{ action: "user.enable", target: "Deleted account" }, "You turned the account of someone who’s since gone back on"],
      [{ action: "user.role", target: me, detail: "Made an admin", actorEmail: "boss@example.com" }, "boss@example.com made you an admin"],
      [{ action: "user.delete", target: "Deleted account" }, "You deleted someone’s account"],
      [{ action: "settings.update", detail: "sign-ups: on to off, monthly cap: US$5.00 to US$2.50" }, "You closed sign-ups and changed the monthly cap from US$5.00 to US$2.50"],
      [{ action: "announcement.create", target: "Hall closed", actorEmail: null }, "Someone who’s since left announced “Hall closed”"],
      [{ action: "feedback.done", target: "Feedback (idea)" }, "You marked someone’s idea as done"],
      [{ action: "feedback.reopen", target: "Feedback (problem)" }, "You reopened a problem someone reported"],
    ];
    for (const [patch, text] of cases) expect(says(patch)).toEqual({ text, lines: [] });
  });

  it("lists what changed in the bells, and copes with what it doesn't know", () => {
    expect(says({ action: "school.update", detail: "Year 9’s bells: Removed\nAnd 3 more" })).toEqual({ text: "You changed the bells and dates", lines: ["Year 9’s bells: Removed", "And 3 more"] });
    expect(says({ action: "settings.update", detail: "something else entirely" })).toEqual({ text: "You changed the settings", lines: ["something else entirely"] });
    expect(says({ action: "school.archive_old", target: "2025" }).text).toBe("You did something: school archive old, 2025");
  });
});

it("says money and times the way people do", () => {
  expect([dollars(0), dollars(431.4), dollars(500)]).toEqual(["US$0.00", "US$4.31", "US$5.00"]);
  expect([0, 0.004, 0.36, 0.4, 12.4].map(smallCents)).toEqual(["0c", "under 0.01c", "0.36c", "0.40c", "12c"]);
  const at = (hours: number) => ago(new Date(NOW - hours * HOUR).toISOString(), NOW, false);
  expect([at(0), at(0.2), at(2), at(20), at(24 * 9), at(24 * 200)]).toEqual(["Just now", "12 min ago", "Today at 8:00 am", "Yesterday at 2:00 pm", "Sat 2 May", "Thu 23 Oct 2025"]);
  expect(exactly("2026-05-11T13:59:00.000Z", NOW, false)).toBe("the end of today");
  expect(exactly("2026-05-15T13:59:00.000Z", NOW, false)).toBe("the end of Fri 15 May");
  expect(exactly("2026-05-12T21:00:00.000Z", NOW, false)).toBe("Wed 13 May at 7:00 am");
  expect(exactly("2026-05-10T23:00:00.000Z", NOW, true)).toBe("today at 09:00");
});
