import "server-only";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import type { Reader } from "./client";
import { NO_USAGE } from "./models";
import { DAYS, type Cell, type CellColour, type Reading } from "./reading";

/**
 * Development only: what the model might copy from a picture of the made-up timetable, week B, with a few things that need
 * checking. It goes through the same steps as a real one from there.
 */

const COLOURS: Record<string, CellColour> = {
  english: "yellow",
  mathematics: "red",
  science: "cyan",
  "design-technology": "purple",
  "textiles-technology": "purple",
  pdhpe: "green",
  "visual-arts": "magenta",
  geography: "khaki",
  sport: "lavender",
};
const DELAY_MS = 5_000;

export const fixtureReader: Reader = async ({ schedule }) => {
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
  const { lessons, subjects } = sampleTimetable();
  const names = new Map(subjects.map(({ id, name }) => [id, name]));
  const cells = lessons
    .filter((lesson) => lesson.week === "B")
    .map((lesson): Cell => {
      const slot = schedule.slots.find(({ id }) => id === lesson.slotId);
      const strip = slot?.kind === "home";
      return {
        day: DAYS[lesson.weekday - 1],
        slot: lesson.slotId,
        rail: lesson.slotId,
        time: strip || !slot ? null : `${slot.start} to ${slot.end}`,
        subject: `${names.get(lesson.subjectId)}${lesson.subjectId.includes("technology") ? " (200h)" : ""} Yr9`,
        teacher: strip ? null : (lesson.teacher?.toUpperCase() ?? null),
        room: strip ? null : (lesson.room ?? null),
        colour: COLOURS[lesson.subjectId] ?? "white",
      };
    });
  const change = (day: Cell["day"], slot: string, changes: Partial<Cell>) => {
    const cell = cells.find((other) => other.day === day && other.slot === slot);
    if (cell) Object.assign(cell, changes);
  };
  change("tue", "2", { room: "118" });
  change("wed", "4", { teacher: "T QUIL" });
  const reading: Reading = {
    kind: "timetable",
    headers: DAYS.slice(0, 5).map((day, i) => ({ day, text: `${day.toUpperCase()} ${10 + i} ${day[0].toUpperCase()}${day.slice(1)}B`, week: "B" })),
    more_weeks: false,
    cut_off: false,
    cells,
    unclear: [{ day: "thu", slot: "3", part: "room" }],
  };
  return { looks: [{ reading, colour: true }], usage: NO_USAGE };
};
