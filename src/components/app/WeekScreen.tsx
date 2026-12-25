"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useBundle, useClock24, useDayContext } from "@/lib/client/app";
import { useMinute, useToday } from "@/lib/client/clock";
import { cycleAt, spanOf, type CycleWeek } from "@/lib/client/week";
import { tasksOn } from "@/lib/client/tasks";
import { nextSchoolDay } from "@/lib/timetable/engine";
import type { Week } from "@/lib/timetable/types";
import { Segmented } from "../ui/Choices";
import { cx } from "../ui/cx";
import { PageHeader } from "../ui/Page";
import { useMedia } from "../ui/useMedia";
import { GapNotice } from "./GapNotice";
import { useHotkeys } from "./hotkeys";
import { openSubject } from "./ui-state";
import { DayColumn, WeekGrid, type Pick } from "./WeekGrid";
import "./week-screen.css";

const pick = ({ block }: Pick) => { if (block.subject) openSubject(block.subject.id); };

/** On a phone the cycle is ten pages side by side: this week, then the next. */
const Pager = ({ cycle, week, onWeek, known, ...rest }: { cycle: CycleWeek[]; week: Week; onWeek: (week: Week) => void; known: (w: CycleWeek) => boolean; clock24: boolean; now: { date: string; minutes: number }; due: Map<string, number>; start: string | null }) => {
  const { start, ...shared } = rest;
  const scroller = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const pages = useMemo(() => cycle.flatMap((w) => w.days.map((day) => ({ day, cycleWeek: w }))), [cycle]);
  const first = Math.max(0, pages.findIndex((p) => p.day.date === start));
  const [at, setAt] = useState(first);
  const span = useMemo(() => spanOf(pages.map((p) => p.day)), [pages]);

  const go = useCallback((index: number, smooth: boolean) => {
    const el = scroller.current;
    el?.scrollTo({ left: index * el.clientWidth, behavior: smooth ? "smooth" : "instant" });
  }, []);
  // Open on today, before it's seen.
  useLayoutEffect(() => { go(first, false); }, [first, go]);

  // The line under the day follows the finger, so it's written straight to the page.
  const onScroll = () => {
    const el = scroller.current;
    if (!el?.clientWidth) return;
    const position = el.scrollLeft / el.clientWidth;
    if (line.current) line.current.style.transform = `translateX(${(position % 5) * 100}%)`;
    // Between Friday and Monday it belongs to neither, so it fades out and in.
    if (line.current) line.current.style.opacity = position % 5 > 4 ? String(Math.abs((position % 1) - 0.5) * 2) : "1";
    const nearest = Math.round(position);
    if (nearest !== at && pages[nearest]) {
      setAt(nearest);
      if (pages[nearest].cycleWeek.week !== week) onWeek(pages[nearest].cycleWeek.week);
    }
  };
  // Choosing A or B up in the header lands on the same day of that week.
  useEffect(() => {
    if (pages[at]?.cycleWeek.week === week) return;
    const index = cycle.findIndex((w) => w.week === week) * 5 + (at % 5);
    go(index, true);
  }, [week, at, pages, cycle, go]);

  const group = Math.floor(at / 5) * 5;
  return (
    <div>
      <div role="tablist" aria-label="Day" className="pager__days">
        <span ref={line} aria-hidden className="pager__line" />
        {pages.slice(group, group + 5).map(({ day }, i) => {
          const chosen = group + i === at;
          const today = day.date === shared.now.date;
          return (
            <button
              key={i} type="button" role="tab" id={`day-tab-${i}`} aria-selected={chosen} aria-controls="day-pages" tabIndex={chosen ? 0 : -1}
              onClick={() => go(group + i, true)}
              onKeyDown={(e) => {
                const to = e.key === "ArrowRight" ? group + i + 1 : e.key === "ArrowLeft" ? group + i - 1 : -1;
                if (to < 0 || to >= pages.length) return;
                e.preventDefault();
                go(to, true);
                document.getElementById(`day-tab-${to % 5}`)?.focus();
              }}
              className={cx("pager__tab", chosen && "text-fg", today && "pager__tab--today")}
            >
              <span aria-hidden>{day.name.slice(0, 3)}</span><span className="sr-only">{day.name}</span>
              {day.date && <span className="pager__date">{Number(day.date.slice(8))}</span>}
            </button>
          );
        })}
      </div>
      <div ref={scroller} id="day-pages" className="pager" onScroll={onScroll}>
        {pages.map(({ day, cycleWeek }, i) => (
          <section key={day.key} role="tabpanel" aria-label={`${day.name}, week ${cycleWeek.week}`} className="pager__page" inert={i !== at || undefined}>
            {day.note && <p className="mb-3 text-small text-fg-2">{day.off && day.note !== "No school" ? `No school, ${day.note}` : day.note}</p>}
            <DayColumn day={day} span={span} known={known(cycleWeek)} onPick={pick} {...shared} />
          </section>
        ))}
      </div>
    </div>
  );
};

export const WeekScreen = () => {
  const context = useDayContext();
  const { tasks } = useBundle();
  const clock24 = useClock24();
  const small = useMedia("(max-width: 767px)");
  const date = useToday();
  const minutes = useMinute();
  const cycle = useMemo(() => cycleAt(context, date), [context, date]);
  const start = useMemo(() => nextSchoolDay(context, date), [context, date]);
  const [week, setWeek] = useState<Week>(cycle[0].week);
  const shown = cycle.find((w) => w.week === week) ?? cycle[0];
  useHotkeys({ ArrowLeft: () => setWeek(cycle[0].week), ArrowRight: () => setWeek(cycle[1].week) });

  const due = useMemo(() => {
    const counts = new Map<string, number>();
    const open = tasks.filter((t) => !t.doneAt);
    for (const { date: on, blocks } of cycle.flatMap((w) => w.days)) if (on) for (const [slot, list] of tasksOn(open, on, blocks).bySlot) counts.set(on + slot, list.length);
    return counts;
  }, [tasks, cycle]);

  const { timetable } = context;
  const year = Number((shown.monday ?? date).slice(0, 4));
  const known = (w: CycleWeek) => w.days.some((d) => d.blocks.some((b) => b.lesson));
  const gap = !timetable?.lessons.length ? "no-timetable" : timetable.schoolYear !== year ? "old-timetable" : known(shown) ? null : "missing-week";
  const now = { date, minutes };

  return (
    <div className="wrap wrap--wide">
      <PageHeader
        className="mb-6 max-md:mb-3"
        title={`Week ${shown.week}`}
        subtitle={shown.when || "No dates for this one yet"}
        actions={
          <Segmented
            label="Week" value={week} onChange={setWeek} className="w-28"
            options={(["A", "B"] as const).map((w) => ({ value: w, label: w, name: `Week ${w}` }))}
          />
        }
      />
      <GapNotice view={{ gap, year, shown }} className="mb-6 max-md:mb-4" />
      {small ? (
        <Pager cycle={cycle} week={week} onWeek={setWeek} known={known} clock24={clock24} now={now} due={due} start={start?.date ?? null} />
      ) : (
        <div key={shown.week} className="page"><WeekGrid days={shown.days} known={known(shown)} clock24={clock24} now={now} due={due} onPick={pick} /></div>
      )}
    </div>
  );
};

export const WeekSkeleton = () => (
  <div className="wrap wrap--wide" aria-hidden>
    <div className="mb-6 max-md:mb-3"><span className="skeleton block h-10 w-36 rounded-chip bg-wash-2 max-md:h-9" /><span className="skeleton mt-1 block h-5.5 w-48 rounded-chip bg-wash" /></div>
    <div className="grid grid-cols-5 gap-2 pl-17 max-md:grid-cols-1 max-md:pt-14 max-md:pl-13">
      {Array.from({ length: 5 }, (_, d) => (
        <div key={d} className={cx("grid gap-2 md:pt-9", d > 0 && "max-md:hidden")}>
          {Array.from({ length: 5 }, (_, i) => <span key={i} className="skeleton block h-20 rounded-[0.5625rem] bg-wash" />)}
        </div>
      ))}
    </div>
  </div>
);
