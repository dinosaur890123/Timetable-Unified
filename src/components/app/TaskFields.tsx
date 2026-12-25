"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import { useMemo } from "react";
import { useClock24, useDayContext } from "@/lib/client/app";
import { useMinute, useToday } from "@/lib/client/clock";
import { listTime, relativeDay, shortDate } from "@/lib/client/format";
import { nextLessonOf } from "@/lib/client/parse-task";
import { dueSlot } from "@/lib/client/tasks";
import { resolveDay, type Context } from "@/lib/timetable/engine";
import { addDays, weekdayOf } from "@/lib/timetable/time";
import type { Subject } from "@/lib/timetable/types";
import { cx } from "../ui/cx";
import { Menu, Popover } from "../ui/Popover";
import { SubjectDot } from "./SubjectTile";

export type Due = { due: string | null; dueSlotId: string | null };
export const NO_DUE: Due = { due: null, dueSlotId: null };

/** "Friday, Period 2" */
export const sayDue = (context: Context, { due, dueSlotId, subjectId }: Due & { subjectId: string | null }, today: string): string | null => {
  if (!due) return null;
  const slot = dueSlot(context, { due, dueSlotId, subjectId });
  return slot ? `${relativeDay(due, today)}, ${slot.label}` : relativeDay(due, today);
};

const CHIP = "press inline-flex h-8 max-w-full items-center gap-2 rounded-lg bg-wash-2 px-2.5 text-small font-medium hover:bg-fg/15 pointer-coarse:h-10";

export const SubjectChip = ({ value, onChange }: { value: string | null; onChange: (subjectId: string | null) => void }) => {
  const { timetable } = useDayContext();
  const subjects = [...(timetable?.subjects ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const subject = subjects.find((s) => s.id === value);
  if (!subjects.length) return null;
  return (
    <Menu
      label="Subject"
      className="max-h-80"
      items={[
        { label: "No subject", checked: !subject, onSelect: () => onChange(null) },
        ...subjects.map((s) => ({ label: s.name, icon: <SubjectDot colour={s.colour} />, checked: s.id === value, onSelect: () => onChange(s.id) })),
      ]}
      trigger={(props) => (
        <button {...props} type="button" className={cx(CHIP, !subject && "text-fg-2")} aria-label={subject ? `Subject: ${subject.name}` : "Choose a subject"}>
          {subject && <SubjectDot colour={subject.colour} />}
          <span className="truncate">{subject?.name ?? "Subject"}</span>
          <ChevronDown size={14} aria-hidden className="shrink-0 text-fg-3" />
        </button>
      )}
    />
  );
};

/** When it's due. Dates where the subject has a lesson are due at the start of that lesson. */
export const DueChip = ({ value, subject, onChange }: { value: Due; subject: Subject | null; onChange: (due: Due) => void }) => {
  const context = useDayContext();
  const today = useToday();
  const minutes = useMinute();
  const clock24 = useClock24();
  const lesson = useMemo(() => (subject ? nextLessonOf(context, subject.id, { date: today, minutes }) : null), [context, subject, today, minutes]);
  const on = (date: string): Due => ({ due: date, dueSlotId: (subject && resolveDay(context, date).slots.find((s) => s.lesson?.subjectId === subject.id)?.id) ?? null });
  const monday = addDays(today, 8 - weekdayOf(today));
  const options: { label: string; detail: string; due: Due }[] = [
    ...(lesson ? [{ label: `Next ${subject!.name}`, detail: `${relativeDay(lesson.date, today)}, ${listTime(lesson.start, clock24)}`, due: { due: lesson.date, dueSlotId: lesson.slotId } }] : []),
    { label: "Today", detail: shortDate(today), due: on(today) },
    { label: "Tomorrow", detail: shortDate(addDays(today, 1)), due: on(addDays(today, 1)) },
    { label: "Next Monday", detail: shortDate(monday), due: on(monday) },
  ];
  const label = sayDue(context, { ...value, subjectId: subject?.id ?? null }, today);
  return (
    <Popover
      label="Due" className="w-72 p-1.5"
      trigger={(props) => (
        <button {...props} type="button" className={cx(CHIP, !label && "text-fg-2")} aria-label={label ? `Due ${label}` : "Choose when it’s due"}>
          <CalendarDays size={14} aria-hidden className="shrink-0 text-fg-3" />
          <span className="truncate">{label ?? "Due"}</span>
          <ChevronDown size={14} aria-hidden className="shrink-0 text-fg-3" />
        </button>
      )}
    >
      {(close) => (
        <>
          {options.map((o) => (
            <button key={o.label} type="button" onClick={() => { onChange(o.due); close(); }} className="flex min-h-9 w-full items-center gap-3 rounded-lg px-2.5 text-left hover:bg-wash pointer-coarse:min-h-11">
              <span className="min-w-0 flex-1 truncate font-medium">{o.label}</span>
              <span className="shrink-0 text-small text-fg-3 tabular-nums">{o.detail}</span>
            </button>
          ))}
          <label className="flex min-h-10 items-center gap-3 rounded-lg px-2.5 pointer-coarse:min-h-11">
            <span className="flex-1 font-medium">On a date</span>
            <input
              type="date" value={value.due ?? ""} min={addDays(today, -365)} max={addDays(today, 730)}
              onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) onChange(on(e.target.value)); }}
              className="h-8 rounded-lg border border-edge bg-ground px-2 text-small max-md:text-base"
            />
          </label>
          {value.due && (
            <button type="button" onClick={() => { onChange(NO_DUE); close(); }} className="mt-1 flex min-h-9 w-full items-center rounded-lg border-t border-line px-2.5 text-left font-medium text-fg-2 hover:bg-wash pointer-coarse:min-h-11">
              No date
            </button>
          )}
        </>
      )}
    </Popover>
  );
};
