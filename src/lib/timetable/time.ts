/** Everything is Sydney time, whatever the device thinks. Dates are "YYYY-MM-DD" and times are minutes past midnight. */

export const TIME_ZONE = "Australia/Sydney";

const PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export type SchoolTime = { date: string; minutes: number };

/** The date, and minutes past midnight including the seconds as a fraction. */
export const sydneyTime = (at: Date = new Date()): SchoolTime => {
  const p = Object.fromEntries(PARTS.formatToParts(at).map(({ type, value }) => [type, value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) + Number(p.second) / 60 };
};

const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);
const DAY = 86_400_000;

export const addDays = (date: string, days: number) => new Date(utc(date) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY);

/** Monday is 1 and Sunday is 7. */
export const weekdayOf = (date: string) => new Date(utc(date)).getUTCDay() || 7;
export const mondayOf = (date: string) => addDays(date, 1 - weekdayOf(date));

export const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

/** "8:55 am" */
export const formatClock = (minutes: number, { period = true } = {}) => {
  const whole = Math.floor(minutes);
  const hour = Math.floor(whole / 60) % 24;
  const text = `${hour % 12 || 12}:${String(whole % 60).padStart(2, "0")}`;
  return period ? `${text} ${hour < 12 ? "am" : "pm"}` : text;
};

export const formatDate = (date: string, options: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) =>
  new Intl.DateTimeFormat("en-AU", { ...options, timeZone: "UTC" }).format(utc(date));
