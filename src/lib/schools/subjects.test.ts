import { describe, expect, it } from "vitest";
import { subjectId } from "@/server/import/names";
import { sghsSubjects } from "./sghs-subjects";
import { neatName, recognise } from "./subjects";

const neat = (printed: string, year = 9) => neatName(printed, sghsSubjects, year).name;

describe("neat names", () => {
  it.each([
    ["English Yr9", "English"],
    ["MATHS YR9", "Mathematics"],
    ["Design and Technology (200h) Yr9", "Design & Technology"],
    ["Design & Tech Yr9", "Design & Technology"],
    ["Textiles (200h) Yr9", "Textiles Technology"],
    ["Computer Tech (100h) Yr9", "Computing Technology"],
    ["Photographic and Digital Media (100h) Yr9", "Photography & Digital Media"],
    ["Physical Activity & Sports Studies (200h) Yr9", "PASS"],
    ["Food Tech", "Food Technology"],
    ["Mathernatics Yr9", "Mathematics"],
    ["Personal Development, Health & Physical Education", "PDHPE"],
  ])("%s is %s", (printed, name) => expect(neat(printed)).toBe(name));

  it("leaves alone what it doesn't know, and what only looks close", () => {
    expect(neat("Robotics Club Yr9")).toBe("Robotics Club");
    expect(neat("Wood Technology (200h) Yr9")).toBe("Wood Technology");
    expect(neat("Dance Yr9")).toBe("Dance");
    expect(neat("Mathematics Extension 1", 12)).toBe("Mathematics Extension 1");
    expect(recognise("", sghsSubjects, 9)).toBeNull();
    expect(recognise("and the", sghsSubjects, 9)).toBeNull();
  });

  it("tells the HSC courses apart", () => {
    expect(neat("Maths Ext 1 Yr11", 11)).toBe("Mathematics Extension 1");
    expect(neat("Mathematics Extension 2 Yr12", 12)).toBe("Mathematics Extension 2");
    expect(neat("English (Advanced) Yr11", 11)).toBe("English Advanced");
    expect(neat("Textiles and Design Yr12", 12)).toBe("Textiles & Design");
    expect(neat("Textiles and Design (200h) Yr9", 9)).toBe("Textiles Technology");
    expect(neat("Latin Continuers Yr11", 11)).toBe("Latin");
    expect(neat("Music 2 Yr11", 11)).toBe("Music 2");
    expect(neat("Scripture Yr9")).toBe("SRE");
  });

  it("knows which subject HSIE is in each year", () => {
    expect(neat("HSIE Yr9", 9)).toBe("Geography");
    expect(neat("HSIE Yr10", 10)).toBe("History");
    expect(neat("HSIE - History Yr9", 9)).toBe("History");
    expect(neat("HSIE", 8)).toBe("HSIE");
  });

  it("tells an elective from the compulsory course, only in the year there are both", () => {
    expect(neat("History Yr10", 10)).toBe("History");
    expect(neat("History (200h) Yr10", 10)).toBe("Elective History");
    expect(neat("History Elective Yr10", 10)).toBe("Elective History");
    expect(neatName("History (100h) Yr10", sghsSubjects, 10)).toEqual({ name: "Elective History", unsure: true });
    expect(neat("History (200h) Yr9", 9)).toBe("History");
    expect(neat("Geography (200h) Yr9", 9)).toBe("Elective Geography");
  });

  it("keeps the ids students already have, and gives every subject its own", () => {
    const ids = sghsSubjects.map(({ name }) => subjectId(name));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(["english", "mathematics", "design-technology", "textiles-technology", "pdhpe", "visual-arts"]));
    for (const { name, also = [], everyone = [], chosen = [] } of sghsSubjects) {
      for (const year of [...everyone, ...chosen]) for (const other of [name, ...also]) expect(recognise(other, sghsSubjects, year)?.name, `${other}, Year ${year}`).toBe(name);
    }
  });
});
