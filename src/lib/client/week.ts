import { fillSlots, resolveDay, scheduleFor, type Context } from "@/lib/timetable/engine";
import { addDays, daysBetween, mondayOf } from "@/lib/timetable/time";
import type { BellSchedule, Timetable, Week } from "@/lib/timetable/types";
import { toBlocks, type Block } from "./day";
import { dateRange, dayMonth, WEEKDAYS } from "./format";

/** The two-week cycle as something to look at. Pure. */

export type WeekDay = {
  key: string;
  weekday: number;
  name: string;
  /** The date it next falls on, when that's known. */
  date: string | null;
  blocks: Block[];
};

/** Five days of one week letter. `merge` off keeps every slot apart, for editing. */
export const daysOf = (schedule: BellSchedule | null, timetable: Timetable | null, week: Week, monday: string | null = null, merge = true): WeekDay[] =>
  WEEKDAYS.map((name, i) => {
    const slots = schedule ? fillSlots(schedule, timetable, week, i + 1) : [];
    return {
      key: `${week}${i + 1}`,
      weekday: i + 1,
      name,
      date: monday && addDays(monday, i),
      blocks: merge ? toBlocks(slots) : slots.map((s) => ({ ...s, ids: [s.id], number: s.kind === "class" ? (/(\d+)\s*$/.exec(s.label)?.[1] ?? s.id) : null })),
    };
  });

export type CycleWeek = { week: Week; monday: string | null; /** "This week, 11 to 15 May" */ when: string; days: WeekDay[] };

/** Both weeks of the cycle, the one that's on (or coming up) first. */
export const cycleAt = (context: Context, today: string): CycleWeek[] => {
  const { school, yearGroup } = context;
  const year = (monday: string | null) => Number((monday ?? today).slice(0, 4));
  const thisMonday = mondayOf(today);
  const found = new Map<Week, string>();
  for (let i = 0; i < 20 && found.size < 2; i++) {
    const monday = addDays(thisMonday, i * 7);
    for (let d = 0; d < 5; d++) {
      const date = addDays(monday, d);
      if (date < today) continue;
      const day = resolveDay(context, date);
      if (day.status !== "school" || !day.week) continue;
      if (!found.has(day.week)) found.set(day.week, monday);
      break;
    }
  }
  const order: Week[] = [...found.keys()];
  for (const week of ["A", "B"] as const) if (!order.includes(week)) order.push(week);
  const schedule = scheduleFor(school, yearGroup);
  return order.map((week) => {
    const monday = found.get(week) ?? null;
    const timetable = context.timetable?.schoolYear === year(monday) ? context.timetable : null;
    const away = monday ? daysBetween(thisMonday, monday) / 7 : null;
    const dates = monday && dateRange(monday, addDays(monday, 4));
    const when = away === null ? "" : away === 0 ? `This week, ${dates}` : away === 1 ? `Next week, ${dates}` : `From ${dayMonth(monday!)}`;
    return { week, monday, when, days: daysOf(schedule, timetable, week, monday) };
  });
};

/** The hours a set of days covers. */
export const spanOf = (days: WeekDay[]) => {
  const blocks = days.flatMap((d) => d.blocks);
  return { from: Math.min(...blocks.map((b) => b.start)), to: Math.max(...blocks.map((b) => b.end)) };
};
