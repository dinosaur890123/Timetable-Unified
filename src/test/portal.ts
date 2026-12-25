import sharp from "sharp";
import { sghs } from "@/lib/schools/sghs";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { toMinutes } from "@/lib/timetable/time";
import type { Lesson, Timetable, Week } from "@/lib/timetable/types";

/**
 * Draws a screenshot of a school portal that doesn't exist, with the made-up timetable in it, laid out the way the real one is. Real
 * screenshots have real teachers' names in them, so they're never kept here.
 */

const COLOURS: Record<string, string> = {
  english: "#ffff00", mathematics: "#ff0000", science: "#00ffff", "design-technology": "#9900cc", "textiles-technology": "#9900cc", pdhpe: "#00ff00",
  "visual-arts": "#ff33ff", geography: "#bfbf80", sport: "#9f8fef", assembly: "#ffffff", hive: "#ffffff",
};
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LIGHT_TEXT = new Set(["design-technology", "textiles-technology"]);
const text = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export type PortalOptions = {
  timetable?: Timetable;
  week?: Week;
  /** The date on Monday's column. */
  monday?: number;
  width?: number;
  height?: number;
  /** Columns for the weekend, as the real one has. */
  weekend?: boolean;
  /** Changes what's printed in some cells, to be misread or to check that something was fixed. */
  change?: (lesson: Lesson) => Lesson | null;
};

export const portalSvg = ({ timetable = sampleTimetable(), week = "B", monday = 11, width = 1600, height = 845, weekend = true, change = (l) => l }: PortalOptions = {}) => {
  const { slots } = sghs.defaults.schedules[0];
  const [left, top] = [48, 72];
  const column = (width - left) / (weekend ? 6.85 : 5);
  const [from, to] = [toMinutes("07:40"), toMinutes("16:15")];
  const y = (clock: string) => top + ((toMinutes(clock) - from) / (to - from)) * (height - top);
  const parts: string[] = [
    `<rect width="${width}" height="${height}" fill="#0f0f0f"/>`,
    `<rect x="3" y="6" width="75" height="23" rx="3" fill="#0a5c94"/><text x="14" y="21" fill="#fff" font-size="10.5" font-weight="700">Time-based</text><text x="93" y="21" fill="#eee" font-size="10.5">Block-based</text>`,
    `<rect y="32" width="${width}" height="40" fill="#333"/>`,
  ];
  DAYS.slice(0, weekend ? 7 : 5).forEach((day, i) => {
    const x = left + column * i;
    parts.push(
      `<path d="M${x} ${top}V${height}" stroke="#262626"/>`,
      `<text x="${x + column / 2 - 14}" y="49" text-anchor="end" fill="#aaa" font-size="11">${day.toUpperCase()}</text><text x="${x + column / 2 - 10}" y="50" fill="#fff" font-size="15" font-weight="700">${monday + i}</text>`,
      `<text x="${x + column / 2 + 12}" y="49" fill="#999" font-size="11">${i < 5 ? day + week : "Weekend"}</text>`,
      `<text x="${x + column / 2}" y="67" text-anchor="middle" fill="#fff" font-size="8.5">+pending changes</text>`,
    );
  });
  for (const slot of slots) {
    const [a, b] = [y(slot.start), y(slot.end)];
    parts.push(`<rect x="36" y="${a}" width="11" height="${b - a - 1}" rx="3" fill="#2b83ae"/><text x="41.5" y="${(a + b) / 2 + 3}" text-anchor="middle" fill="#dff" font-size="7">${slot.id}</text>`);
  }
  for (const raw of timetable.lessons.filter((l) => l.week === week)) {
    const lesson = change(raw);
    const slot = lesson && slots.find((s) => s.id === lesson.slotId);
    const subject = lesson && timetable.subjects.find((s) => s.id === lesson.subjectId);
    if (!lesson || !slot || !subject) continue;
    const x = left + column * (lesson.weekday - 1) + 1;
    const [a, b] = [y(slot.start), y(slot.end)];
    const ink = LIGHT_TEXT.has(subject.id) ? "#fff" : "#111";
    const clock = (time: string) => `${Number(time.slice(0, 2)) % 12 || 12}:${time.slice(3)} ${Number(time.slice(0, 2)) < 12 ? "AM" : "PM"}`;
    parts.push(
      `<rect x="${x}" y="${a}" width="${column - 1.5}" height="${b - a - 1}" fill="${COLOURS[subject.id] ?? "#ffffff"}"/>`,
      `<text x="${x + 7}" y="${a + 16}" fill="${ink}" font-size="12" font-weight="700">${text(subject.name)}${subject.id.includes("technology") ? " (200h)" : ""} Yr9</text>`,
      `<text x="${x + column - 14}" y="${a + 16}" text-anchor="middle" fill="${ink}" font-size="10">${slot.id}</text>`,
    );
    if (slot.kind === "home") continue;
    parts.push(`<text x="${x + 7}" y="${a + 28}" fill="${ink}" opacity="0.4" font-size="7.5">${clock(slot.start)} to ${clock(slot.end)}</text>`);
    if (lesson.teacher) {
      const w = lesson.teacher.length * 7.2 + 10;
      parts.push(`<rect x="${x + 7}" y="${a + 33}" width="${w}" height="14" fill="#333"/><text x="${x + 12}" y="${a + 44}" fill="#fff" font-size="10.5">${text(lesson.teacher.toUpperCase())}</text>`);
    }
    if (lesson.room) {
      parts.push(`<rect x="${x + 7}" y="${a + 50}" width="${lesson.room.length * 6.5 + 8}" height="14" fill="#fff"/><text x="${x + 11}" y="${a + 60.5}" fill="#111" font-size="10" font-family="monospace">${text(lesson.room)}</text>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Roboto, Arial, Helvetica, sans-serif">${parts.join("")}</svg>`;
};

export const portalPicture = (options?: PortalOptions) => sharp(Buffer.from(portalSvg(options)));
export const portalPng = (options?: PortalOptions) => portalPicture(options).png().toBuffer();
