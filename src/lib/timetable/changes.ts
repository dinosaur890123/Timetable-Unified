import { supportedYears, weekLetterAt } from "./engine";
import { addDays, formatClock, formatDate, toMinutes, weekdayOf } from "./time";
import type { BellSchedule, BellSlot, CalendarDay, SchoolData, Term } from "./types";

/**
 * What changed between two copies of the school's bells, terms and days, in words. An admin reads it before saving, and the log
 * keeps it afterwards, so both say the same thing.
 */

export type Change = { about: string; lines: string[] };

const full = (date: string) => formatDate(date).replace(/,/g, "");
const and = (items: (string | number)[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : String(items[0] ?? ""));

export const sayYears = (years: number[]) => (years.length === 1 ? `Year ${years[0]}` : `Years ${and([...years].sort((a, b) => a - b))}`);

/** "8:55 to 9:55 am", or "11:25 am to 12:25 pm". */
export const sayTimes = (start: string, end: string) => {
  const [from, to] = [toMinutes(start), toMinutes(end)];
  return `${formatClock(from, { period: from < 720 !== to < 720 })} to ${formatClock(to)}`;
};
export const scheduleSpan = ({ slots }: Pick<BellSchedule, "slots">) => {
  const usual = slots.filter((s) => !s.optional);
  const counted = usual.length ? usual : slots;
  return counted.length ? { start: counted[0].start, end: counted.reduce((latest, s) => (s.end > latest ? s.end : latest), "") } : null;
};
const sayPeriods = (slots: BellSlot[]) => {
  const n = slots.filter((s) => s.kind === "class" && !s.optional).length;
  return `${n} ${n === 1 ? "period" : "periods"}`;
};
export const saySchedule = (schedule: Pick<BellSchedule, "slots">) => {
  const span = scheduleSpan(schedule);
  return span ? `${sayTimes(span.start, span.end)}, ${sayPeriods(schedule.slots)}` : "no times yet";
};
const bellsName = (schedule: BellSchedule) => (schedule.yearGroups.length ? `${sayYears(schedule.yearGroups)}’s bells` : `“${schedule.name}” bells`);

// ---- Bells ---------------------------------------------------------------------------------------------------------------

const KINDS = { class: "a period", home: "roll call", break: "a break" } as const;

const slotLines = (before: BellSlot, after: BellSlot, timesToo: boolean): string[] => {
  const lines: string[] = [];
  if (before.label !== after.label) lines.push(`${before.label} is now called ${after.label}`);
  if (timesToo && (before.start !== after.start || before.end !== after.end)) lines.push(`${after.label} is ${sayTimes(after.start, after.end)}, instead of ${sayTimes(before.start, before.end)}`);
  if (before.kind !== after.kind) lines.push(`${after.label} counts as ${KINDS[after.kind]}`);
  if (Boolean(before.optional) !== Boolean(after.optional)) lines.push(after.optional ? `${after.label} only shows for people with a class in it` : `${after.label} shows for everyone`);
  return lines;
};

/** The same number of minutes added to every bell, or null. */
const shiftBetween = (pairs: [BellSlot, BellSlot][]) => {
  const by = pairs.map(([b, a]) => [toMinutes(a.start) - toMinutes(b.start), toMinutes(a.end) - toMinutes(b.end)]).flat();
  return pairs.length > 2 && by[0] !== 0 && by.every((n) => n === by[0]) ? by[0] : null;
};

const scheduleLines = (before: BellSchedule, after: BellSchedule): string[] => {
  const lines: string[] = [];
  if (before.name !== after.name) lines.push(`Renamed from “${before.name}” to “${after.name}”`);
  const gone = before.slots.filter((s) => !after.slots.some((a) => a.id === s.id));
  const fresh = after.slots.filter((s) => !before.slots.some((b) => b.id === s.id));
  // Taken out and put back under another code is one change, not two.
  const recoded = gone.flatMap((g) => {
    const same = fresh.find((f) => f.label === g.label || (f.start === g.start && f.end === g.end));
    return same ? [[g, same] as [BellSlot, BellSlot]] : [];
  });
  const kept = after.slots.flatMap((a) => {
    const b = before.slots.find((s) => s.id === a.id);
    return b ? [[b, a] as [BellSlot, BellSlot]] : [];
  });
  const pairs = [...kept, ...recoded];
  const shift = shiftBetween(pairs);
  const span = scheduleSpan(after);
  if (shift !== null && span) lines.push(`Every bell is ${Math.abs(shift)} ${Math.abs(shift) === 1 ? "minute" : "minutes"} ${shift > 0 ? "later" : "earlier"}, so the day runs ${sayTimes(span.start, span.end)}`);
  for (const [b, a] of recoded) lines.push(`${a.label}’s code is ${a.id}, instead of ${b.id}`);
  for (const [b, a] of pairs) lines.push(...slotLines(b, a, shift === null));
  for (const s of fresh) if (!recoded.some(([, a]) => a === s)) lines.push(`${s.label} is added, ${sayTimes(s.start, s.end)}${s.optional ? ", for people with a class in it" : ""}`);
  for (const s of gone) if (!recoded.some(([b]) => b === s)) lines.push(`${s.label} is removed`);
  return lines;
};

const scheduleChanges = (before: SchoolData, after: SchoolData): Change[] => {
  const changes: Change[] = [];
  const had = supportedYears(before);
  const has = supportedYears(after);
  for (const schedule of after.schedules) {
    const old = before.schedules.find((s) => s.id === schedule.id);
    // Bells made for a day that's new as well are part of what's said about that day.
    if (!old && !schedule.yearGroups.length && after.days.some((d) => d.scheduleId === schedule.id)) continue;
    const opened = schedule.yearGroups.filter((y) => !had.includes(y));
    const moved = schedule.yearGroups.filter((y) => had.includes(y) && !old?.yearGroups.includes(y));
    const lines = [
      ...(opened.length ? [`${sayYears(opened)} ${opened.length === 1 ? "opens" : "open"}, so those students can sign up`] : []),
      ...(moved.length ? [`${sayYears(moved)} ${moved.length === 1 ? "moves" : "move"} onto these bells`] : []),
      ...(old ? scheduleLines(old, schedule) : [`${opened.length || moved.length ? "The day runs" : "New, for one-off days:"} ${saySchedule(schedule)}`]),
    ];
    if (lines.length) changes.push({ about: bellsName(schedule), lines });
  }
  for (const old of before.schedules) {
    if (after.schedules.some((s) => s.id === old.id)) continue;
    changes.push({ about: bellsName(old), lines: ["Removed"] });
  }
  const closed = had.filter((y) => !has.includes(y));
  if (closed.length) changes.push({ about: sayYears(closed), lines: [`${closed.length === 1 ? "Closes. It has" : "Close. They have"} no bells any more`] });
  return changes;
};

// ---- Terms ---------------------------------------------------------------------------------------------------------------

export const termName = (term: Pick<Term, "name" | "start">) => `${term.name} ${term.start.slice(0, 4)}`;

/** Whether the letters of the days both copies share have swapped over. */
export const lettersSwapped = (before: Term, after: Term) => {
  const from = before.start > after.start ? before.start : after.start;
  const to = before.end < after.end ? before.end : after.end;
  return from <= to && weekLetterAt(before, from) !== weekLetterAt(after, from);
};

const termLines = (before: Term, after: Term): string[] => {
  const lines: string[] = [];
  if (before.name !== after.name) lines.push(`Renamed from ${before.name} to ${after.name}`);
  if (before.start !== after.start) lines.push(`Starts ${full(after.start)}, instead of ${full(before.start)}`);
  if (before.end !== after.end) lines.push(`Ends ${full(after.end)}, instead of ${full(before.end)}`);
  if (before.weekOne !== after.weekOne) lines.push(`Week 1 is the week of ${full(after.weekOne)}, instead of ${full(before.weekOne)}`);
  if (lettersSwapped(before, after)) lines.push(`A and B weeks swap over, so it starts on week ${weekLetterAt(after, after.start)}`);
  else if (after.letterChecked && !before.letterChecked) lines.push(`Checked: it starts on week ${weekLetterAt(after, after.start)}`);
  else if (before.weekOneLetter !== after.weekOneLetter) lines.push(`Week 1 is ${after.weekOneLetter}`);
  return lines;
};

const termChanges = (before: SchoolData, after: SchoolData): Change[] => [
  ...after.terms.flatMap((term) => {
    const old = before.terms.find((t) => t.id === term.id);
    const lines = old ? termLines(old, term) : [`Added, ${full(term.start)} to ${full(term.end)}, starting on week ${weekLetterAt(term, term.start)}`];
    return lines.length ? [{ about: termName(term), lines }] : [];
  }),
  ...before.terms.filter((old) => !after.terms.some((t) => t.id === old.id)).map((old) => ({ about: termName(old), lines: ["Removed"] })),
];

// ---- One-off days ----------------------------------------------------------------------------------------------------------

export type DayRange = { from: string; to: string; day: CalendarDay; days: CalendarDay[] };

const yearsOf = (day: CalendarDay) => [...(day.yearGroups ?? [])].sort((a, b) => a - b);
const sameThing = (a: CalendarDay, b: CalendarDay) =>
  a.type === b.type && a.label === b.label && (a.scheduleId ?? null) === (b.scheduleId ?? null) && yearsOf(a).join() === yearsOf(b).join();
/** The next weekday, so a Friday runs on to a Monday. */
const nextWeekday = (date: string) => addDays(date, weekdayOf(date) >= 5 ? 8 - weekdayOf(date) : 1);

/** Days in order, with the same thing on school days in a row joined up. */
export const joinDays = (days: CalendarDay[]): DayRange[] => {
  const ranges: DayRange[] = [];
  for (const day of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    const run = ranges.findLast((r) => sameThing(r.day, day) && nextWeekday(r.to) === day.date);
    if (run) {
      run.to = day.date;
      run.days.push(day);
    } else ranges.push({ from: day.date, to: day.date, day, days: [day] });
  }
  return ranges.sort((a, b) => a.from.localeCompare(b.from));
};

export const sayRange = ({ from, to }: Pick<DayRange, "from" | "to">) => {
  if (from === to) return full(from);
  const short = (date: string, month: boolean) => formatDate(date, { weekday: "long", day: "numeric", ...(month && { month: "long" }) }).replace(/,/g, "");
  return `${short(from, from.slice(0, 7) !== to.slice(0, 7))} to ${short(to, true)}`;
};

/** "No school: King’s Birthday", or "Early finish: 8:55 am to 1:20 pm, instead of 8:55 am to 3:20 pm". */
export const sayDay = (day: CalendarDay, school: SchoolData): string => {
  const years = yearsOf(day);
  const who = years.length ? `, for ${sayYears(years)}` : "";
  if (day.type === "off") return `No school${who}: ${day.label}`;
  if (day.type === "note") return `Note${who}: ${day.label}`;
  const bells = school.schedules.find((s) => s.id === day.scheduleId);
  const span = bells && scheduleSpan(bells);
  if (!span) return `${day.label}${who}: bells still to choose`;
  const times = sayTimes(span.start, span.end);
  const usual = new Set((years.length ? years : supportedYears(school)).flatMap((y) => {
    const theirs = school.schedules.find((s) => s.yearGroups.includes(y));
    const normal = theirs && scheduleSpan(theirs);
    return normal ? [sayTimes(normal.start, normal.end)] : [];
  }));
  const [normal] = usual;
  return `${day.label}${who}: ${times}${usual.size === 1 && normal !== times ? `, instead of ${normal}` : ""}${bells.name.startsWith(day.label) ? "" : ` (“${bells.name}” bells)`}`;
};

const dayChanges = (before: SchoolData, after: SchoolData): Change[] => {
  const key = (day: CalendarDay) => JSON.stringify([day.date, day.type, day.label, day.scheduleId ?? null, yearsOf(day)]);
  const left = after.days.map(key);
  const gone = before.days.filter((day) => {
    const at = left.indexOf(key(day));
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
  const kept = before.days.map(key);
  const fresh = after.days.filter((day) => {
    const at = kept.indexOf(key(day));
    if (at >= 0) kept.splice(at, 1);
    return at < 0;
  });
  const added = joinDays(fresh);
  const removed = joinDays(gone);
  const changes = added.map((range) => {
    const was = removed.findIndex((r) => r.from === range.from && r.to === range.to);
    const old = was >= 0 ? removed.splice(was, 1)[0] : null;
    return { at: range.from, about: sayRange(range), lines: [sayDay(range.day, after), ...(old ? [`It was: ${sayDay(old.day, before)}`] : [])] };
  });
  return [...changes, ...removed.map((range) => ({ at: range.from, about: sayRange(range), lines: [`Removed: ${sayDay(range.day, before)}`] }))]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map(({ about, lines }) => ({ about, lines }));
};

export const describeChanges = (before: SchoolData, after: SchoolData): Change[] => [
  ...scheduleChanges(before, after), ...termChanges(before, after), ...dayChanges(before, after),
];

/** For the log: one line per thing, and "and 3 more" rather than a sentence cut in half. */
export const changesAsText = (changes: Change[], most = 500): string => {
  const lines = changes.map(({ about, lines: said }) => `${about}: ${said.join(". ")}`);
  const kept: string[] = [];
  for (const line of lines) {
    const rest = lines.length - kept.length;
    if ([...kept, line].join("\n").length > most - (rest > 1 ? 16 : 0)) return [...kept, kept.length ? `And ${rest} more` : `${line.slice(0, most - 16)}…`].join("\n");
    kept.push(line);
  }
  return kept.join("\n");
};
