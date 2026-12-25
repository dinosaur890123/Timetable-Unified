import "server-only";
import { sydneyTime } from "@/lib/timetable/time";

/** The moment a Sydney date began. Daylight saving moves it, so it's found by trying both offsets. */
export const midnight = (date: string): Date => {
  const utc = Date.parse(`${date}T00:00:00Z`);
  for (const hours of [11, 10]) {
    const guess = new Date(utc - hours * 3_600_000);
    const local = sydneyTime(guess);
    if (local.date === date && local.minutes === 0) return guess;
  }
  return new Date(utc - 10 * 3_600_000);
};

export const startOfDay = (now = new Date()) => midnight(sydneyTime(now).date);
export const startOfMonth = (now = new Date()) => midnight(`${sydneyTime(now).date.slice(0, 7)}-01`);
export const monthOf = (now = new Date()) => sydneyTime(now).date.slice(0, 7);

/** Postgres writes times inside JSON its own way. The app always gets the same ISO format. */
export const iso = <T extends string | null>(time: T) => (time === null ? null : new Date(time).toISOString()) as T extends string ? string : null;
