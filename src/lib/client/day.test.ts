import { describe, expect, it } from "vitest";
import { sghs } from "@/lib/schools/sghs";
import type { Context } from "@/lib/timetable/engine";
import { resolveDay } from "@/lib/timetable/engine";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { toMinutes } from "@/lib/timetable/time";
import { fiveArcs, angleToTime, arcAt, isFestive, lookOf, timeToAngle } from "@/components/ring/day-arcs";
import { fromSydney } from "./clock";
import { holidaysAt, stepDay, todayView, toBlocks } from "./day";
import { duration, relativeDay, sayRoom } from "./format";
import { cycleAt } from "./week";

const school = sghs.defaults;
const context: Context = { school, timetable: sampleTimetable(2026), yearGroup: 9 };
const at = (text: string, more: Partial<Parameters<typeof todayView>[0]> = {}) => {
  const [date, clock] = text.split(" ");
  return todayView({ context, now: { date, minutes: toMinutes(clock) }, ...more });
};

describe("todayView", () => {
  it("counts down in class", () => {
    const view = at("2026-05-11 09:21");
    expect(view).toMatchObject({ state: "class", live: true, title: "Monday", subtitle: "11 May, week 4B", gap: null, focus: { above: "English", big: { until: 595 }, below: "until 9:55, room 207" } });
  });
  it("shows the room between classes", () => {
    expect(at("2026-05-11 09:57")).toMatchObject({ state: "gap", focus: { above: "Mathematics", big: { text: "204" }, below: "starts 10:00", spoken: "room 204" } });
  });
  it("counts down to a class with no room instead", () => {
    expect(at("2026-05-15 09:57").focus).toMatchObject({ above: "Assembly", big: { until: 600 } });
  });
  it("says what follows a break and Hive", () => {
    expect(at("2026-05-11 11:05")).toMatchObject({ state: "break", focus: { above: "Recess", below: "then Science, 217" } });
    expect(at("2026-05-11 13:30").focus).toMatchObject({ above: "Lunch 1", below: "then Lunch 2 until 2:05" });
    expect(at("2026-05-11 14:10")).toMatchObject({ state: "home", focus: { above: "Hive", below: "then Textiles Technology, 220" } });
  });
  it("treats sport over Hive as one long class", () => {
    const view = at("2026-05-14 14:10");
    expect(view).toMatchObject({ state: "class", focus: { above: "Sport", big: { until: 920 } } });
    expect(view.blocks.at(-1)).toMatchObject({ ids: ["HR", "5"], number: "5", start: 845, end: 920 });
  });
  it("moves on to the next school day after the last bell", () => {
    expect(at("2026-05-11 15:20")).toMatchObject({ state: "after", live: false, title: "That’s Monday done", shown: { date: "2026-05-12" }, heading: { title: "Tomorrow" }, focus: { above: "Tomorrow", big: { text: "8:55" } }, ring: { kind: "rest", lit: true } });
    expect(at("2026-05-15 15:30")).toMatchObject({ title: "Enjoy the weekend", heading: { title: "Monday", detail: "18 May, week 5A" } });
    expect(at("2026-06-05 15:30").title).toBe("Enjoy the long weekend");
    expect(at("2026-07-03 15:30")).toMatchObject({ title: "Enjoy the break", heading: { title: "First day back" }, focus: { above: "Holidays", big: { text: "17" } } });
  });
  it("knows a weekend, a public holiday and the holidays", () => {
    expect(at("2026-05-16 10:00")).toMatchObject({ state: "weekend", title: "Saturday", heading: { title: "Monday" } });
    expect(at("2026-06-08 10:00")).toMatchObject({ state: "off", title: "King’s Birthday", subtitle: "Monday 8 June, no school", heading: { title: "Tomorrow" } });
    const summer = at("2026-12-25 10:00", { context: { ...context, timetable: sampleTimetable(2027) } });
    expect(summer).toMatchObject({ state: "holidays", title: "Summer holidays", gap: null, heading: { title: "First day back", detail: "Wednesday 3 February, week 2B" }, focus: { big: { text: "40" }, below: "days left" } });
    expect(at("2026-12-26 10:00").state).toBe("holidays"); // a Saturday, but nobody's counting
    expect(at("2027-02-02 18:00")).toMatchObject({ state: "holidays", focus: { above: "Tomorrow", big: { text: "8:55" } } });
    expect(at("2028-03-01 10:00")).toMatchObject({ state: "unknown", blocks: [] });
  });
  it("says why classes are missing", () => {
    expect(at("2026-12-25 10:00")).toMatchObject({ gap: "old-timetable", year: 2027, known: false });
    expect(at("2026-05-11 09:21", { context: { ...context, timetable: null } })).toMatchObject({ gap: "no-timetable", state: "class", focus: { above: "Period 1" } });
    const onlyA = { ...sampleTimetable(2026), lessons: sampleTimetable(2026).lessons.filter((l) => l.week === "A") };
    expect(at("2026-05-11 09:21", { context: { ...context, timetable: onlyA } })).toMatchObject({ gap: "missing-week", known: false });
  });
  it("tells a free period from one it knows nothing about", () => {
    const t = sampleTimetable(2026);
    const free = { ...t, lessons: t.lessons.filter((l) => !(l.week === "B" && l.weekday === 1 && l.slotId === "3")) };
    expect(at("2026-05-11 11:30", { context: { ...context, timetable: free } })).toMatchObject({ state: "free", focus: { above: "Free period", below: "then Visual Arts, 101" } });
  });
  it("has a word at midnight", () => {
    expect(at("2026-05-12 00:40").night).toEqual({ headline: "Go to bed", detail: "Design & Technology starts in 8 h 15 min." });
    expect(at("2026-05-16 01:00").night?.headline).toBe("Still up?");
    expect(at("2026-05-12 05:00").night).toBeNull();
  });
  it("shows another day without pretending it's now", () => {
    expect(at("2026-05-11 09:21", { selected: "2026-05-14" })).toMatchObject({ away: true, live: false, title: "Thursday", focus: { above: "First bell" }, ring: { kind: "day", live: false } });
    expect(at("2026-05-11 16:00", { selected: "2026-05-11" })).toMatchObject({ away: false, title: "Monday", shown: { date: "2026-05-11" } });
    expect(at("2026-05-11 09:21", { selected: "2026-06-08" })).toMatchObject({ focus: { above: "King’s Birthday", big: { text: "Off" } } });
  });
  it("can use 24 hours", () => expect(at("2026-05-11 14:30", { clock24: true }).focus.below).toBe("until 15:20, room 220"));
});

describe("days", () => {
  it("steps over weekends and holidays, but not days off", () => {
    expect(stepDay(context, "2026-05-15", 1)).toBe("2026-05-18");
    expect(stepDay(context, "2026-06-05", 1)).toBe("2026-06-08");
    expect(stepDay(context, "2026-12-25", 1)).toBe("2027-02-03");
    expect(stepDay(context, "2026-12-25", -1)).toBe("2026-12-17");
  });
  it("measures the holidays", () => {
    expect(holidaysAt(school, "2026-12-18")?.fraction).toBe(0);
    expect(holidaysAt(school, "2027-02-02")).toMatchObject({ daysLeft: 1, back: "2027-02-03" });
    expect(holidaysAt(school, "2026-05-11")).toBeNull();
    expect(["2026-04-10", "2026-07-10", "2026-10-01", "2026-12-20"].map((d) => holidaysAt(school, d)?.name)).toEqual(["Autumn holidays", "Winter holidays", "Spring holidays", "Summer holidays"]);
  });
  it("puts the week that's on first", () => {
    expect(cycleAt(context, "2026-05-13").map((w) => [w.week, w.when])).toEqual([["B", "This week, 11 to 15 May"], ["A", "Next week, 18 to 22 May"]]);
    expect(cycleAt(context, "2026-05-16")[0]).toMatchObject({ week: "A", when: "Next week, 18 to 22 May" });
    expect(cycleAt(context, "2026-12-25").map((w) => w.week)).toEqual(["B", "A"]);
  });
  it("reads well", () => {
    expect([relativeDay("2026-05-11", "2026-05-11"), relativeDay("2026-05-15", "2026-05-11"), relativeDay("2026-05-18", "2026-05-11")]).toEqual(["Today", "Friday", "Mon 18 May"]);
    expect([duration(34), duration(60), duration(84.2), duration(0.2)]).toEqual(["34 min", "1 h", "1 h 25 min", "1 min"]);
    expect([sayRoom("204"), sayRoom("B12"), sayRoom("Gym")]).toEqual(["room 204", "room B12", "Gym"]);
  });
  it("moves the clock to a Sydney time, in and out of daylight saving", () => {
    expect(new Date(fromSydney("2026-05-11T09:20")!).toISOString()).toBe("2026-05-10T23:20:00.000Z");
    expect(new Date(fromSydney("2027-02-03T09:20:30")!).toISOString()).toBe("2027-02-02T22:20:30.000Z");
    expect(fromSydney("tomorrow")).toBeNull();
  });
});

describe("the ring", () => {
  const blocks = toBlocks(resolveDay(context, "2026-05-11").slots);
  const arcs = fiveArcs(blocks, true)!;
  it("gives each class an arc", () => {
    expect(arcs.map((a) => a.start)).toEqual([535, 600, 680, 745, 860]);
    expect([arcAt(arcs, 540), arcAt(arcs, 597), arcAt(arcs, 919)]).toEqual([0, -1, 4]);
  });
  it("always has five, however long the day is", () => {
    const five = (n: number) => fiveArcs(blocks.filter((b) => b.kind === "class").slice(0, n), true);
    for (const n of [1, 2, 3, 4]) expect(five(n)).toHaveLength(5);
    const long = [...blocks, ...[0, 1, 2].map((i) => ({ ...blocks[0], id: `x${i}`, start: 930 + i * 65, end: 990 + i * 65 }))];
    expect(fiveArcs(long, true)).toHaveLength(5);
    expect(fiveArcs([], true)).toBeNull();
  });
  it("turns time into an angle and back", () => {
    for (const m of [520, 535, 560, 597, 640, 700, 800, 900, 940]) expect(angleToTime(arcs, timeToAngle(arcs, m))).toBeCloseTo(m, 6);
    expect(timeToAngle(arcs, 565)).toBeCloseTo(36);
    expect([timeToAngle(arcs, 0), timeToAngle(arcs, 1440)]).toEqual([0, 360]);
    const short = fiveArcs(blocks.slice(0, 1), true)!; // one class cut into five, so its arcs touch
    for (const m of [540, 560, 580]) expect(angleToTime(short, timeToAngle(short, m))).toBeCloseTo(m, 6);
  });
  it("lights the live arc up to now, and keeps some light in finished ones", () => {
    const look = lookOf({ kind: "day", blocks, known: true, live: true }, 630);
    expect(look.arcs[1]).toMatchObject({ lit: 1, elapsed: 0.5 });
    expect(look.arcs[0].lit).toBeGreaterThan(0);
    expect(look.arcs[0].lit).toBeLessThan(0.5);
    expect(look.arcs[2].lit).toBe(0);
    expect(look.honey).toBe(0);
  });
  it("loosens at breaks, makes honeycomb at Hive, and fills over the holidays", () => {
    const day = { kind: "day", blocks, known: true, live: true } as const;
    expect(lookOf(day, 665).arcs.every((a) => a.loose > 0)).toBe(true);
    expect(lookOf(day, 850)).toMatchObject({ honey: 1 });
    expect(lookOf({ kind: "holidays", fraction: 0.5 }, 600).arcs.map((a) => Number((a.lit ? Math.min(1, a.elapsed) : 0).toFixed(2)))).toEqual([1, 1, 0.5, 0, 0]);
    expect(lookOf({ kind: "rest", lit: true, bell: 920 }, 920.1).arcs[0].lit).toBe(1);
    expect(lookOf({ kind: "rest", lit: true, bell: 920 }, 921).arcs[0].lit).toBeLessThan(0.5);
  });
  it("puts the lights up in December", () => expect(["2026-11-30", "2026-12-25", "2027-01-06", "2027-01-07"].map(isFestive)).toEqual([false, true, true, false]));
});
