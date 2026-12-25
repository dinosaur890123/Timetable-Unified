import { describe, expect, it } from "vitest";
import { sghs } from "@/lib/schools/sghs";
import type { BellSlot } from "@/lib/timetable/types";
import { addAfter, finishEarly, idFor, nameFor, pushFrom, sameSlots, slotDoubts, slotProblems, sortSlots, swapWithNext } from "./bells";

const usual = sghs.defaults.schedules[0].slots;
const change = (id: string, patch: Partial<BellSlot>) => usual.map((s) => (s.id === id ? { ...s, ...patch } : s));
const times = (slots: BellSlot[]) => slots.map((s) => `${s.id} ${s.start}-${s.end}`);

describe("what's wrong", () => {
  it("is nothing with the bells we have", () => {
    expect(slotProblems(usual)).toEqual([]);
    expect(slotDoubts(usual)).toEqual([]);
  });

  it("is said plainly, beside the row it's about", () => {
    const at = usual.findIndex((s) => s.id === "2");
    expect(slotProblems(change("2", { label: " " }))).toEqual([{ slot: at, field: "label", message: "Row 3 needs a name." }]);
    expect(slotProblems(change("2", { id: "" }))).toEqual([{ slot: at, field: "id", message: "Period 2 needs a code." }]);
    expect(slotProblems(change("2", { id: "1" }))).toEqual([{ slot: at, field: "id", message: "Period 2 and Period 1 have the same code, 1. Each needs its own." }]);
    expect(slotProblems(change("2", { end: "10:00" }))[0].message).toBe("Period 2 ends when it starts.");
    expect(slotProblems(change("2", { end: "09:00" }))[0].message).toBe("Period 2 ends before it starts.");
    expect(slotProblems(change("2", { start: "" }))[0].message).toBe("Period 2 needs a start time.");
  });

  it("offers a way out of an overlap that really works", () => {
    const longer = change("1", { end: "10:10" });
    const [problem] = slotProblems(longer);
    expect(problem).toMatchObject({ message: "Period 2 starts before Period 1 ends.", push: 10 });
    const fixed = pushFrom(longer, problem.slot, problem.push!);
    expect(slotProblems(fixed)).toEqual([]);
    expect(fixed.at(-1)).toMatchObject({ start: "15:35", end: "16:35" });

    const jumbled = [usual[2], usual[1], ...usual.slice(3)];
    expect(slotProblems(jumbled)[0]).toMatchObject({ message: "Period 1 is before Period 2, but listed after it.", sort: true });
    expect(slotProblems(sortSlots(jumbled))).toEqual([]);
    // There's no room to push the day past midnight.
    expect(slotProblems([{ ...usual[1], end: "23:50" }, { ...usual[2], start: "23:30", end: "23:55" }])[0].push).toBeUndefined();
  });

  it("wonders about slips that are allowed", () => {
    expect(slotDoubts([{ ...usual[1], start: "02:20", end: "03:20" }])[0].message).toMatch(/very early/);
    expect(slotDoubts(change("1", { end: "09:05" })).map((d) => d.message)).toEqual(["Period 1 is only 10 minutes long.", "There’s nothing in the 55 minutes before Period 2."]);
  });
});

describe("moving things", () => {
  it("swaps two rows and keeps the day's shape", () => {
    const at = usual.findIndex((s) => s.id === "2");
    const swapped = swapWithNext(usual, at);
    expect(times(swapped.slice(at, at + 2))).toEqual(["R1 10:00-10:20", "2 10:20-11:20"]);
    expect(slotProblems(swapped)).toEqual([]);
    expect(sameSlots(swapWithNext(swapped, at), usual)).toBe(true);
  });

  it("puts a new row in the gap, or a new period on the end", () => {
    const middle = addAfter(usual, 1);
    expect(middle[2]).toMatchObject({ id: "X", label: "", start: "09:55", end: "10:00" });
    const end = addAfter(usual, usual.length - 1);
    expect(end.at(-1)).toMatchObject({ id: "7", label: "Period 7", start: "16:30", end: "17:30" });
    expect(slotProblems(end)).toEqual([]);
    expect(slotProblems(addAfter([], -1))).toEqual([]);
  });
});

describe("finishing early", () => {
  it("can run the usual bells and stop", () => {
    expect(times(finishEarly(usual, "13:20", "cut")!)).toEqual(["0 07:50-08:50", "1 08:55-09:55", "2 10:00-11:00", "R1 11:00-11:20", "3 11:20-12:20", "4 12:25-13:20"]);
    expect(finishEarly(usual, "12:22", "cut")!.at(-1)!.id).toBe("3");
    expect(finishEarly(usual, "07:00", "cut")).toBeNull();
  });

  it("can fit every period in by shortening them", () => {
    const early = finishEarly(usual, "14:20", "squeeze")!;
    expect(times(early)).toEqual(["0 07:50-08:50", "1 08:55-09:45", "2 09:50-10:40", "R1 10:40-11:00", "3 11:00-11:50", "4 11:55-12:40", "L1 12:40-13:00", "L2 13:00-13:20", "HR 13:20-13:35", "5 13:35-14:20"]);
    expect(slotProblems(early)).toEqual([]);
    for (const at of ["11:30", "12:07", "13:03", "14:59", "15:20"]) {
      const day = finishEarly(usual, at, "squeeze");
      if (day) expect([slotProblems(day), day.at(-1)!.end]).toEqual([[], at]);
    }
    expect(finishEarly(usual, "10:30", "squeeze")).toBeNull();
    expect(finishEarly(usual, "16:00", "squeeze")).toBeNull();
  });
});

it("makes ids and names nothing else has", () => {
  expect(idFor("Early finish (1:20 pm)", [])).toBe("early-finish-1-20-pm");
  expect(idFor("Early finish", ["early-finish", "early-finish-2"])).toBe("early-finish-3");
  expect(idFor("早退", [])).toBe("bells");
  expect(nameFor("Year 10", ["Year 10"])).toBe("Year 10 2");
});
