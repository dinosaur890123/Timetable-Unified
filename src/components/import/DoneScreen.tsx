"use client";

import { CalendarDays, Copy, ImageUp } from "lucide-react";
import { useMemo } from "react";
import { useBundle, useClock24, useDayContext } from "@/lib/client/app";
import { useMinute, useToday } from "@/lib/client/clock";
import { longDate, relativeDay, sayRoom, sayTime } from "@/lib/client/format";
import { countClasses, fromTimetable } from "@/lib/client/import/editor";
import { nextSchoolDay, scheduleFor, type DaySlot } from "@/lib/timetable/engine";
import { addDays, daysBetween } from "@/lib/timetable/time";
import type { Timetable, Week } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { Bar, useArrive } from "./Bar";
import { slotsFor } from "./grid";
import { MiniWeek } from "./MiniWeek";

type Props = { letter: Week; timetable: Timetable; onAdd: (letter: Week) => void; onCopy: (letter: Week) => void; onClose: () => void };

/** The fortnight so far: what's in, what's next, and the one thing left to do if there is one. */
export const DoneScreen = ({ letter, timetable, onAdd, onCopy, onClose }: Props) => {
  const { school, user } = useBundle();
  const context = useDayContext();
  const today = useToday();
  const minute = useMinute();
  const clock24 = useClock24();
  const heading = useArrive();

  const schedule = scheduleFor(school, user.yearGroup ?? 0);
  const weeks = useMemo(() => (schedule ? (["A", "B"] as const).map((w) => ({ w, week: fromTimetable(timetable, w, schedule) })) : []), [timetable, schedule]);
  const other: Week = letter === "A" ? "B" : "A";
  const missing = !weeks.some(({ w, week }) => w === other && countClasses(week) > 0);

  const next = useMemo(() => {
    const said = (slot: DaySlot) => `${slot.subject!.name} at ${sayTime(slot.start, clock24)}${slot.lesson?.room ? `, ${sayRoom(slot.lesson.room)}` : ""}.`;
    const isClass = (slot: DaySlot) => slot.lesson !== null && slot.subject !== null && slot.kind === "class";
    const day = nextSchoolDay(context, today);
    const later = day?.date === today ? day.slots.filter((s) => isClass(s) && s.start > minute) : [];
    if (later.length) return `Next up is ${said(later[0])}`;
    // Today's classes are over or under way, so it's the next day that matters.
    const after = day?.date === today ? nextSchoolDay(context, addDays(today, 1)) : day;
    const first = after?.slots.find(isClass);
    if (!after || !first) return null;
    return daysBetween(today, after.date) > 6 ? `School’s back on ${longDate(after.date)}, starting with ${said(first)}` : `${relativeDay(after.date, today)} starts with ${said(first)}`;
  }, [context, today, minute, clock24]);

  if (!schedule) return null;
  return (
    <div className="done">
      <Bar onClose={onClose} />
      <div className="done__body">
        <div>
          <h1 ref={heading} tabIndex={-1} className="text-title font-semibold outline-none max-md:text-[1.875rem] max-md:leading-9">{missing ? `Week ${letter} is in` : "Both weeks are in"}</h1>
          <p className="mt-2 max-w-[27rem] text-pretty text-fg-2">{missing ? `School runs on two weeks. Add week ${other} and you’re done.` : "That’s your whole timetable."} {next}</p>
          <div className="mt-7 flex flex-wrap gap-2">
            {missing ? (
              <>
                <Button variant="primary" size="lg" icon={<ImageUp size={18} />} onClick={() => onAdd(other)}>Add week {other}</Button>
                <Button size="lg" href="/today">Go to Today</Button>
              </>
            ) : (
              <>
                <Button variant="primary" size="lg" href="/today">Go to Today</Button>
                <Button size="lg" href="/week" icon={<CalendarDays size={18} />}>See the week</Button>
              </>
            )}
          </div>
          {missing && <Button variant="ghost" className="-ml-3 mt-2 max-w-full" icon={<Copy size={16} />} onClick={() => onCopy(other)}><span className="truncate">Start it from a copy of week {letter}</span></Button>}
        </div>
        <div className="done__weeks">
          {weeks.map(({ w, week }) => (
            <figure key={w} className={cx("done__week", w === letter && "done__week--new")}>
              <MiniWeek week={week} slots={slotsFor(schedule, week, false)} className="mini--large" />
              <figcaption className="mt-2.5 text-small text-fg-2">Week {w}{w === other && missing && <span className="text-fg-3">, not added yet</span>}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </div>
  );
};
