import { describe, expect, it } from "vitest";
import { sghs } from "@/lib/schools/sghs";
import { toMinutes } from "@/lib/timetable/time";
import { angleToTime, DAY_END, DAY_START, describeTime, OPENING_TIME, periodFill, PERIODS, timeToAngle } from "./sampleDay";

const slots = sghs.defaults.schedules[0].slots;

describe("the landing page's sample day", () => {
  it("runs to Year 9's bells", () => {
    const bells = slots.filter(s => s.kind === "class" && !s.optional).map(s => [toMinutes(s.start), toMinutes(s.end)]);
    expect(PERIODS.map(p => [p.start, p.end])).toEqual(bells);
  });

  it("opens halfway through the first period", () => {
    expect(periodFill(OPENING_TIME)).toEqual([0.5, 0, 0, 0, 0]);
  });

  it("names each break", () => {
    const labels = [520, 540, 597, 665, 742, 810, 850, 930].map(m => describeTime(m).label);
    expect(labels).toEqual(["Before school", "Period 1", "Next up", "Recess", "Next up", "Lunch", "Hive", "After school"]);
    expect(describeTime(810).left).toBe(35);
  });

  it("turns times into angles and back", () => {
    for (let m = DAY_START; m <= DAY_END; m += 7) expect(angleToTime(timeToAngle(m))).toBeCloseTo(m, 6);
    expect(timeToAngle(DAY_START)).toBe(0);
    expect(timeToAngle(DAY_END)).toBe(360);
  });
});
