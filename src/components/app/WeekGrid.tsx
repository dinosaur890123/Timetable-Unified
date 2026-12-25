"use client";

import type { CSSProperties, ReactNode } from "react";
import { roomOf, type Block } from "@/lib/client/day";
import { dayMonth, listTime, sayRoom } from "@/lib/client/format";
import { spanOf, type WeekDay } from "@/lib/client/week";
import { cx } from "../ui/cx";
import "./week-grid.css";

export type Pick = { day: WeekDay; block: Block };
type Shared = {
  /** The timetable covers this week, so an empty period is free. */
  known?: boolean;
  clock24?: boolean;
  onPick?: (pick: Pick) => void;
  /** Blocks to draw attention to, as `${weekday}${slotId}`, and why. */
  flags?: Map<string, string>;
  /** Tasks due in a class, as `${date}${slotId}`. */
  due?: Map<string, number>;
  /** Marks today and what's on now. */
  now?: { date: string; minutes: number } | null;
  /** What to call an empty slot that can be picked. */
  emptyLabel?: string;
};

const Item = ({ day, block, known = true, clock24 = false, onPick, flags, due, now, emptyLabel, from }: Shared & { day: WeekDay; block: Block; from: number }) => {
  const { subject, lesson } = block;
  const live = now?.date === day.date && now !== null && now !== undefined && now.minutes >= block.start && now.minutes < block.end;
  const style = { "--at": block.start - from, "--for": block.end - block.start, "--progress": live ? (now.minutes - block.start) / (block.end - block.start) : 0 } as CSSProperties;
  if (block.kind !== "class" && !lesson?.room) {
    return <div className="week__gap" style={style}><span className="sr-only">{block.label}, {listTime(block.start, clock24)} to {listTime(block.end, clock24)}</span></div>;
  }
  const flag = block.ids.map((id) => flags?.get(`${day.weekday}${id}`)).find(Boolean);
  const tasks = day.date ? block.ids.reduce((n, id) => n + (due?.get(`${day.date}${id}`) ?? 0), 0) : 0;
  const name = subject ? subject.name : known ? (emptyLabel ?? "Free") : (emptyLabel ?? block.label);
  const room = roomOf(block);
  const inside: ReactNode = (
    <>
      <span className="week__name">
        <span className="week__long">{name}</span>
      </span>
      {(room || lesson?.teacher) && (
        <span className="week__where">
          {room && <span>{sayRoom(room) !== room && <span className="sr-only">room </span>}{room}</span>}
          {lesson?.teacher && <span className="week__who">{lesson.teacher}</span>}
        </span>
      )}
      <span className="sr-only">, {day.name} {listTime(block.start, clock24)}{live ? ", now" : ""}{tasks ? `, ${tasks} due` : ""}{flag ? `, check this: ${flag}` : ""}</span>
      {tasks > 0 && <span aria-hidden className="week__due">{tasks}</span>}
      {flag && <span aria-hidden className="week__flag" title={flag} />}
    </>
  );
  const look = cx("week__block", !subject && "week__block--empty", live && "week__block--now", flag && "week__block--flag", block.end - block.start < 40 ? "week__block--short" : block.end - block.start < 55 && "week__block--tight");
  return onPick && (subject || emptyLabel) ? (
    <button type="button" data-subject={subject?.colour} className={look} style={style} onClick={() => onPick({ day, block })}>{inside}</button>
  ) : (
    <div data-subject={subject?.colour} className={look} style={style}>{inside}</div>
  );
};

const NowLine = ({ day, from, minutes }: { day: WeekDay; from: number; minutes: number }) => {
  const inClass = day.blocks.some((b) => b.kind === "class" && minutes >= b.start && minutes < b.end);
  return <span aria-hidden className={cx("week__now", inClass && "week__now--dot")} style={{ "--at": minutes - from } as CSSProperties} />;
};

/** Five days side by side, as tall as they are long. For anywhere with 44rem to spare. */
export const WeekGrid = ({ days, className, ...shared }: Shared & { days: WeekDay[]; className?: string }) => {
  const { from, to } = spanOf(days);
  if (!Number.isFinite(from)) return null;
  const scale = days.reduce((longest, d) => (d.blocks.length > longest.blocks.length ? d : longest), days[0]).blocks;
  const { now, clock24 = false } = shared;
  return (
    <div className={cx("week", days.some((d) => d.note) && "week--notes", className)} style={{ "--long": to - from } as CSSProperties}>
      <div className="week__times" aria-hidden>
        <div className="week__head" />
        <div className="week__column">
          {scale.map((b) => (
            <span key={b.id} className={cx("week__time", b.kind !== "class" && "week__time--gap")} style={{ "--at": b.start - from, "--for": b.end - b.start } as CSSProperties}>
              {b.kind === "class" ? listTime(b.start, clock24) : b.label}
            </span>
          ))}
        </div>
      </div>
      {days.map((day) => {
        const today = now?.date === day.date && now !== null && now !== undefined;
        const running = today && !day.off;
        return (
          <section key={day.key} className="week__day" data-today={today ? "" : undefined} data-off={day.off ? "" : undefined} aria-label={[day.date ? `${day.name} ${dayMonth(day.date)}` : day.name, day.note].filter(Boolean).join(", ")}>
            <h2 className="week__head">
              <span className="font-medium">{day.name}</span>
              {day.date && <span className="week__date">{Number(day.date.slice(8))}</span>}
              {day.note && <span className="week__note">{day.note}</span>}
            </h2>
            <div className="week__column">
              {day.blocks.map((block) => <Item key={block.id} day={day} block={block} from={from} {...shared} now={running ? now : null} />)}
              {running && now.minutes >= from && now.minutes < to && <NowLine day={day} from={from} minutes={now.minutes} />}
            </div>
          </section>
        );
      })}
    </div>
  );
};

/** One of those days on its own, for a phone. Times go beside it. */
export const DayColumn = ({ day, span, ...shared }: Shared & { day: WeekDay; span: { from: number; to: number } }) => {
  const { from, to } = span;
  const { clock24 = false } = shared;
  const now = day.off ? null : shared.now;
  return (
    <div className="week week--one" data-off={day.off ? "" : undefined} style={{ "--long": to - from } as CSSProperties}>
      <div className="week__times" aria-hidden>
        <div className="week__column">
          {day.blocks.map((b) => (
            <span key={b.id} className={cx("week__time", b.kind !== "class" && "week__time--gap")} style={{ "--at": b.start - from, "--for": b.end - b.start } as CSSProperties}>
              {b.kind === "class" ? listTime(b.start, clock24) : ""}
            </span>
          ))}
        </div>
      </div>
      <div className="week__column">
        {day.blocks.map((block) => <Item key={block.id} day={day} block={block} from={from} {...shared} now={now} />)}
        {day.blocks.filter((b) => b.kind !== "class" && !b.lesson?.room).map((b) => (
          <span key={b.id} aria-hidden className="week__break" style={{ "--at": b.start - from, "--for": b.end - b.start } as CSSProperties}>{b.label}</span>
        ))}
        {now && now.date === day.date && now.minutes >= from && now.minutes < to && <NowLine day={day} from={from} minutes={now.minutes} />}
      </div>
    </div>
  );
};
