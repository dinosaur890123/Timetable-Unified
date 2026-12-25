import { daysBetween, formatClock, formatDate, weekdayOf } from "@/lib/timetable/time";

/** Times and dates as the app writes them. */

/** "8:55" in a list, or "08:55" for someone who likes 24 hours. */
export const listTime = (minutes: number, clock24: boolean) =>
  clock24 ? `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(Math.floor(minutes % 60)).padStart(2, "0")}` : formatClock(minutes, { period: false });

/** "8:55 am" in a sentence. */
export const sayTime = (minutes: number, clock24: boolean) => (clock24 ? listTime(minutes, true) : formatClock(minutes));

const plain = (text: string) => text.replace(/,/g, "");
export const longDate = (date: string) => plain(formatDate(date, { weekday: "long", day: "numeric", month: "long" }));
export const mediumDate = (date: string) => plain(formatDate(date, { weekday: "short", day: "numeric", month: "short" }));
export const dayMonth = (date: string) => plain(formatDate(date, { day: "numeric", month: "long" }));
export const shortDate = (date: string) => plain(formatDate(date, { day: "numeric", month: "short" }));
export const weekdayName = (date: string) => formatDate(date, { weekday: "long" });

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const;

/** "11 to 15 May", or "29 June to 3 July". */
export const dateRange = (from: string, to: string) =>
  from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} to ${dayMonth(to)}` : `${dayMonth(from)} to ${dayMonth(to)}`;

/** "Today", "Tomorrow", "Friday", then "Friday 22 May" once a weekday alone could mean two things. */
export const relativeDay = (date: string, today: string) => {
  const days = daysBetween(today, date);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1 && days < 7) return weekdayName(date);
  return mediumDate(date);
};

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "34 min", "1 h 24 min". Rounded up, so it never says 0 while there's still time. */
export const duration = (minutes: number) => {
  const total = Math.max(0, Math.ceil(minutes - 1e-6));
  const hours = Math.floor(total / 60);
  if (!hours) return `${total} min`;
  return total % 60 ? `${hours} h ${total % 60} min` : `${hours} h`;
};

/** "room 204", but only "Gym" or "Library". */
export const sayRoom = (room: string) => (/^[a-z]{0,2}\d/i.test(room) ? `room ${room}` : room);

/** Typed apostrophes, set properly: "King's" to "King’s". */
export const curly = (text: string) => text.replace(/(\w)'(\w)/g, "$1’$2");

export const isWeekend = (date: string) => weekdayOf(date) > 5;
