import { describe, expect, it } from "vitest";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { inSchoolOrder, matchSubjects, offersFor } from "./subjects";

const { subjects } = sampleTimetable();
const names = (typed: string, mine = subjects) => matchSubjects(typed, mine, 9).map((o) => o.name);

describe("finding a subject", () => {
  it("offers theirs, then the usual ones they haven't got", () => {
    expect(names("").slice(0, subjects.length)).toEqual(subjects.map((s) => s.name).sort((a, b) => a.localeCompare(b)));
    expect(names("", [])).toEqual(["English", "Mathematics", "Science", "Geography", "PDHPE", "Sport", "Assembly"]);
    expect(matchSubjects("", [], 10).map((o) => o.name)).toContain("History");
  });
  it("offers the school's electives, and says which history is which", () => {
    expect(offersFor(9).electives).toEqual(expect.arrayContaining(["History", "Commerce", "Latin"]));
    expect(offersFor(9).electives.some((name) => name.includes("Geography"))).toBe(false); // it isn't running
    expect(offersFor(10).electives).toContain("Elective History");
    expect(offersFor(7).everyone).toContain("English");
  });
  it("lists compulsory subjects, then electives, then what isn't really a subject", () => {
    const order = ["Hive", "Sport", "Visual Arts", "Science", "Robotics", "English", "Commerce"].map((name) => ({ name }));
    expect(inSchoolOrder(order, 9).map((s) => s.name)).toEqual(["English", "Science", "Commerce", "Visual Arts", "Robotics", "Hive", "Sport"]);
  });
  it.each([["sci", "Science"], ["maths", "Mathematics"], ["des tech", "Design & Technology"], ["art", "Visual Arts"], ["ENGLISH", "English"], ["pe", "PDHPE"], ["textiles", "Textiles Technology"], ["computer tech", "Computing Technology"], ["photo", "Photography & Digital Media"], ["hsie", "Geography"]])("takes %s to be %s", (typed, name) => {
    expect(names(typed)[0]).toBe(name);
  });
  it("always lets them have exactly what they typed", () => {
    expect(names("underwater basket weaving")).toEqual(["Underwater basket weaving"]);
    expect(names("sci").at(-1)).toBe("Sci");
    expect(names("science").filter((n) => n.toLowerCase() === "science")).toHaveLength(1);
  });
});
