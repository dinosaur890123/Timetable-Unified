import { describe, expect, it } from "vitest";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { matchSubjects, USUAL } from "./subjects";

const { subjects } = sampleTimetable();
const names = (typed: string, mine = subjects) => matchSubjects(typed, mine).map((o) => o.name);

describe("finding a subject", () => {
  it("offers theirs, then the usual ones they haven't got", () => {
    expect(names("").slice(0, subjects.length)).toEqual(subjects.map((s) => s.name).sort((a, b) => a.localeCompare(b)));
    expect(names("").at(-1)).toBe("History");
    expect(names("", [])).toEqual(USUAL);
  });
  it.each([["sci", "Science"], ["maths", "Mathematics"], ["des tech", "Design & Technology"], ["art", "Visual Arts"], ["ENGLISH", "English"], ["pe", "PDHPE"]])("takes %s to be %s", (typed, name) => {
    expect(names(typed)[0]).toBe(name);
  });
  it("always lets them have exactly what they typed", () => {
    expect(names("underwater basket weaving")).toEqual(["Underwater basket weaving"]);
    expect(names("sci").at(-1)).toBe("Sci");
    expect(names("science").filter((n) => n.toLowerCase() === "science")).toHaveLength(1);
  });
});
