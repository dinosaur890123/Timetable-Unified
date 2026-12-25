import type { CSSProperties } from "react";
import { toMinutes } from "@/lib/timetable/time";
import type { BellSlot } from "@/lib/timetable/types";
import { cx } from "../ui/cx";
import "./admin.css";

type Span = { from: number; to: number };
const known = (slots: BellSlot[]) => slots.filter((s) => s.start && s.end && s.end > s.start);

/** The stretch of the day that covers all of these, so two strips can be drawn to the same scale. */
export const spanOf = (...days: BellSlot[][]): Span => {
  const slots = days.flatMap(known);
  return slots.length ? { from: Math.min(...slots.map((s) => toMinutes(s.start))), to: Math.max(...slots.map((s) => toMinutes(s.end))) } : { from: 9 * 60, to: 15 * 60 };
};

/** A day's bells to scale. Only a picture: whatever's in it is always written nearby as well. */
export const DayStrip = ({ slots, span = spanOf(slots), thin, hours, clock24 = false, on, wrong, className }: {
  slots: BellSlot[]; span?: Span; thin?: boolean; hours?: boolean; clock24?: boolean; /** The row someone's in. */ on?: number | null; /** Rows with something to fix. */ wrong?: Set<number>; className?: string;
}) => {
  const long = Math.max(1, span.to - span.from);
  const at = (minutes: number) => (minutes - span.from) / long;
  const first = Math.ceil(span.from / 60);
  const marks = Array.from({ length: Math.max(0, Math.floor(span.to / 60) - first + 1) }, (_, i) => first + i);
  return (
    <div aria-hidden className={cx("strip", className)}>
      <div className={cx("strip__track", thin && "strip__track--thin")}>
        {slots.map((slot, i) => {
          if (!slot.start || !slot.end || slot.end <= slot.start) return null;
          const [start, end] = [toMinutes(slot.start), toMinutes(slot.end)];
          return (
            <span
              key={i} className="strip__slot" data-kind={slot.kind} data-optional={slot.optional && slot.kind === "class" ? "" : undefined} data-on={on === i ? "" : undefined} data-wrong={wrong?.has(i) ? "" : undefined}
              style={{ "--at": at(start), "--for": (end - start) / long } as CSSProperties}
            >
              <span className="strip__fill">{slot.kind === "class" && end - start >= 25 ? slot.id : ""}</span>
            </span>
          );
        })}
      </div>
      {hours && (
        <div className="strip__hours">
          {marks.map((h) => <span key={h} className="strip__hour" style={{ "--at": at(h * 60) } as CSSProperties}>{clock24 ? h : h % 12 || 12}</span>)}
        </div>
      )}
    </div>
  );
};
