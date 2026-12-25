import { describe, expect, it } from "vitest";
import { subjectSchema } from "@/lib/timetable/types";
import { assignColours } from "./colours";
import { editDistance, plain, roomName, shortCode, subjectId, subjectName, teacherName, yearsIn } from "./names";

describe("subject names", () => {
  it.each([
    ["Design & Technology (200h) Yr9", "Design & Technology"],
    ["English Yr9", "English"],
    ["PDHPE Yr9", "PDHPE"],
    ["Year 9 Assembly", "Assembly"],
    ["Yr 9 - Music (100 hours)", "Music"],
    ["Commerce (100hrs) Year 9", "Commerce"],
    ["History Yr9A", "History"],
    ["VISUAL ARTS YR9", "Visual Arts"],
    ["HISTORY AND THE ENVIRONMENT", "History and the Environment"],
    ["PDHPE & STEM", "PDHPE & STEM"],
    ["Music 1 Yr12", "Music 1"],
    ["Year 10 Maths Standard 2", "Maths Standard 2"],
    ["  Food\u00a0 Technology\t(200h)", "Food Technology"],
    ["iSTEM Yr9", "iSTEM"],
    ["Yr9", "Yr9"],
    ["中文 Yr9", "中文"],
  ])("%s", (printed, name) => expect(subjectName(printed)).toBe(name));

  it("notices which years are mentioned", () => {
    expect(yearsIn("Science Yr10")).toEqual([10]);
    expect(yearsIn("Science")).toEqual([]);
    expect(yearsIn("Year 11 and Year 12 study")).toEqual([11, 12]);
  });

  it("drops anything invisible or that flips text around", () => {
    expect(subjectName("Eng\u200blish\u202e Yr9\u0000")).toBe("English");
    expect(plain("a\u2028b\r\nc")).toBe("a b c");
  });

  it("fits what the app allows, whatever it's given", () => {
    for (const nasty of ["x".repeat(500), "😀".repeat(100), "<script>alert(1)</script>", "'; drop table user; --", "Z̸̢a̴l̷g̵o̶".repeat(20), "((((((", "Yr9 Yr9 Yr9", "𝕄𝕒𝕥𝕙𝕤"]) {
      const name = subjectName(nasty);
      const subject = { id: subjectId(name), name, short: shortCode(name, new Set()), colour: 0 };
      expect(subjectSchema.safeParse(subject).success, nasty.slice(0, 20)).toBe(true);
      expect(name.isWellFormed()).toBe(true);
    }
  });
});

describe("subject ids", () => {
  it("are the same however it was printed", () => {
    expect(subjectId("Design & Technology")).toBe("design-technology");
    expect(subjectId(subjectName("DESIGN & TECHNOLOGY YR9"))).toBe("design-technology");
    expect(subjectId("Français")).toBe("francais");
  });
  it("stay short, steady and separate", () => {
    const [long, longer] = ["Contemporary Indigenous Perspectives in Art One", "Contemporary Indigenous Perspectives in Art Two"].map(subjectId);
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long).not.toBe(longer);
    expect(subjectId("中文")).toBe(subjectId("中文"));
    expect(subjectId("中文")).not.toBe(subjectId("日本語"));
  });
});

describe("short codes", () => {
  const code = (name: string) => shortCode(name, new Set());
  it.each([
    ["Mathematics", "MAT"],
    ["English", "ENG"],
    ["Design & Technology", "D&T"],
    ["Visual Arts", "ART"],
    ["PDHPE", "PDH"],
    ["Hive", "HIVE"],
    ["Assembly", "ASM"],
    ["Japanese", "JPN"],
    ["Music 1", "MUS1"],
    ["Mathematics Extension 2", "ME2"],
    ["Marine and Aquaculture Technology", "MAT"],
  ])("%s", (name, short) => expect(code(name)).toBe(short));

  it("never spell anything unfortunate", () => {
    for (const name of ["Hive", "Hivernal", "Assessment", "Sexton Reading", "Analysis", "Japanese", "Cumulative Study"]) {
      expect(code(name)).not.toMatch(/^(HIV|ASS|SEX|ANL|JAP|CUM)$/);
    }
  });

  it("are different for every subject", () => {
    const taken = new Set<string>();
    for (const name of ["Mathematics", "Materials", "Matrix", "Math", "Mat", "Mat A", "Mat B", "Mat C"]) taken.add(shortCode(name, taken));
    expect(taken.size).toBe(8);
  });
});

describe("teachers", () => {
  it.each([
    ["J SMITH", "J Smith"],
    ["J MCTAVISH", "J McTavish"],
    ["F MACDONALD", "F MacDonald"],
    ["F MACKAY", "F Mackay"],
    ["F MACHADO", "F Machado"],
    ["F MACEY", "F Macey"],
    ["N O'DALY", "N O'Daly"],
    ["N O’DALY", "N O'Daly"],
    ["R D'SOUZA", "R D'Souza"],
    ["P VENN-HOLT", "P Venn-Holt"],
    ["P MCVEY-O'DALY", "P McVey-O'Daly"],
    ["T LE", "T Le"],
    ["VAN DER MEER, A", "A Van Der Meer"],
    ["MS QUILL", "Ms Quill"],
    ["J McTavish", "J McTavish"],
    [" [T QUILL] ", "T Quill"],
    ["É ÅSTRÖM", "É Åström"],
    ["", null],
    ["-", null],
    ["TBA", null],
    ["N/A", null],
  ])("%s", (printed, name) => expect(teacherName(printed)).toBe(name));

  it("is null when there isn't one, and never too long", () => {
    expect(teacherName(null)).toBeNull();
    expect(teacherName("A ".repeat(100))!.length).toBeLessThanOrEqual(60);
  });
});

describe("rooms", () => {
  it.each([
    ["207", "207"],
    ["Room 207", "207"],
    ["2O7", "207"],
    ["1I3", "113"],
    ["B7", "B7"],
    ["OVAL", "OVAL"],
    ["Rm S12", "S12"],
    ["I0", "10"],
    ["", null],
    ["--", null],
    ["TBC", null],
  ])("%s", (printed, room) => expect(roomName(printed)).toBe(room));
});

it("counts how far apart two words are", () => {
  expect(editDistance("quill", "quill")).toBe(0);
  expect(editDistance("quill", "quil")).toBe(1);
  expect(editDistance("113", "119")).toBe(1);
  expect(editDistance("abc", "xyz", 2)).toBe(3);
  expect(editDistance("short", "much longer", 2)).toBe(3);
});

describe("colours", () => {
  it("follow the original, without two subjects sharing", () => {
    const colours = assignColours([
      { id: "maths", colour: "red" },
      { id: "english", colour: "yellow" },
      { id: "design", colour: "purple" },
      { id: "textiles", colour: "purple" },
      { id: "arts", colour: "magenta" },
      { id: "hive", colour: "white" },
      { id: "assembly", colour: "white" },
    ]);
    expect(colours.get("maths")).toBe(0);
    expect(colours.get("english")).toBe(1);
    expect(colours.get("design")).toBe(9);
    expect([8, 10]).toContain(colours.get("textiles"));
    expect(colours.get("arts")).toBe(11);
    expect(colours.get("hive")).toBe(7);
    expect(new Set(colours.values()).size).toBe(7);
  });
  it("keep what a student already chose, and steer around it", () => {
    const colours = assignColours([{ id: "maths", colour: "red" }, { id: "music", colour: "red" }], new Map([["maths", 5], ["other", 0]]));
    expect(colours.get("maths")).toBe(5);
    expect(colours.get("music")).not.toBe(0);
  });
  it("are shared fairly once they run out", () => {
    const colours = assignColours(Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, colour: "red" as const })));
    const uses = Object.values(Object.groupBy([...colours.values()], String)).map((group) => group!.length);
    expect(uses).toHaveLength(12);
    expect(Math.max(...uses) - Math.min(...uses)).toBeLessThanOrEqual(1);
  });
});
