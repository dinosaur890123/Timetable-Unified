"use client";

import type { CSSProperties } from "react";
import { flagsAt, keyOf, subjectOf, type WeekDraft } from "@/lib/client/import/editor";
import { cx } from "../ui/cx";
import { DAYS, spanOf, type GridSlot } from "./grid";
import "./import.css";

/** A day small enough to take in at a glance: just its colours, in proportion. */
const Column = ({ week, slots, weekday, order = 0 }: { week: WeekDraft; slots: GridSlot[]; weekday: number; order?: number }) => {
  const { from, to } = spanOf(slots);
  const share = (minutes: number) => `${((minutes / (to - from)) * 100).toFixed(2)}%`;
  return (
    <span className="mini__column">
      {slots.filter((s) => s.kind !== "break").map((s, i) => {
        const subject = subjectOf(week, week.cells[keyOf(weekday, s.id)]?.subjectId);
        if (!subject && s.kind === "home") return null;
        return (
          <span
            key={s.id} data-mini={keyOf(weekday, s.id)} data-subject={subject?.colour} className={cx("mini__block", !subject && "mini__block--empty")}
            style={{ top: share(s.start - from), height: `calc(${share(s.end - s.start)} - 1px)`, "--i": order + i } as CSSProperties}
          />
        );
      })}
    </span>
  );
};

/** The whole week in miniature, to look at. */
export const MiniWeek = ({ week, slots, className }: { week: WeekDraft; slots: GridSlot[]; className?: string }) => (
  <div aria-hidden className={cx("mini", className)}>
    {DAYS.map((day, i) => <Column key={day.weekday} week={week} slots={slots} weekday={day.weekday} order={i * 3} />)}
  </div>
);

/** The same, as the way to get from day to day on a phone. */
export const MiniTabs = ({ week, slots, weekday, onWeekday }: { week: WeekDraft; slots: GridSlot[]; weekday: number; onWeekday: (weekday: number) => void }) => (
  <div role="tablist" aria-label="Day" className="mini mini--tabs">
    <span aria-hidden className="mini__here" style={{ translate: `${(weekday - 1) * 100}%` }}><span /></span>
    {DAYS.map((day) => {
      const here = day.weekday === weekday;
      const unsure = slots.filter((s) => flagsAt(week, keyOf(day.weekday, s.id)).length).length;
      return (
        <button
          key={day.weekday} type="button" role="tab" id={`edit-day-${day.weekday}`} aria-selected={here} aria-controls="edit-days" tabIndex={here ? 0 : -1}
          onClick={(event) => { event.stopPropagation(); onWeekday(day.weekday); }}
          onKeyDown={(event) => {
            const to = event.key === "ArrowRight" ? day.weekday + 1 : event.key === "ArrowLeft" ? day.weekday - 1 : 0;
            if (to < 1 || to > 5) return;
            event.preventDefault();
            onWeekday(to);
            document.getElementById(`edit-day-${to}`)?.focus();
          }}
          className="mini__tab"
        >
          <span className="sr-only">{day.name}{unsure > 0 && `, ${unsure} to check`}</span>
          <span aria-hidden className="mini__name">{day.name.slice(0, 3)}{unsure > 0 && <span aria-hidden className="mini__flag" />}</span>
          <Column week={week} slots={slots} weekday={day.weekday} />
        </button>
      );
    })}
  </div>
);
