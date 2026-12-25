"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { curly, listTime } from "@/lib/client/format";
import { flagsAt, keyOf, subjectOf, type Key, type WeekDraft } from "@/lib/client/import/editor";
import type { Subject } from "@/lib/timetable/types";
import { cx } from "../ui/cx";
import { canFill, DAYS, spanOf, step, type GridDay, type GridSlot } from "./grid";
import { MiniTabs } from "./MiniWeek";
import "../app/week-grid.css";
import "../app/week-screen.css";
import "./import.css";

export type GridProps = {
  week: WeekDraft;
  slots: GridSlot[];
  clock24: boolean;
  selected: Key | null;
  /** The subject being put in, if there's one in hand. */
  brush: Subject | null;
  moving: Key | null;
  /** The dots haven't arrived yet. */
  landing: boolean;
  onPick: (key: Key) => void;
  /** Everything one drag of the mouse goes over. `stroke` is the same throughout. */
  onPaint: (key: Key, mode: "fill" | "clear", stroke: string) => void;
  onMove: (from: Key, to: Key) => void;
  onClear: (key: Key) => void;
  /** They've started typing on a slot. */
  onType: (key: Key, letter: string) => void;
};

const place = (from: number, slot: GridSlot) => ({ "--at": slot.start - from, "--for": slot.end - slot.start }) as CSSProperties;

type SlotProps = Pick<GridProps, "week" | "clock24" | "selected" | "moving"> & { day: GridDay; slot: GridSlot; from: number; focusable: boolean; phone?: boolean };

const Slot = ({ week, clock24, selected, moving, day, slot, from, focusable, phone }: SlotProps) => {
  const key = keyOf(day.weekday, slot.id);
  const cell = week.cells[key];
  const subject = subjectOf(week, cell?.subjectId);
  const flags = flagsAt(week, key);
  if (!canFill(slot, week, key)) return null;
  const minutes = slot.end - slot.start;
  const spoken = [cell?.room && `room ${cell.room}`, cell?.teacher, day.name, slot.label, listTime(slot.start, clock24), !subject && "empty"].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      data-key={key}
      data-subject={subject?.colour}
      tabIndex={focusable ? 0 : -1}
      aria-pressed={selected === key || moving === key || undefined}
      className={cx("week__block slot", !subject && "week__block--empty", minutes < 40 && "week__block--short", flags.length > 0 && "slot--flag", selected === key && "slot--on", moving === key && "slot--moving")}
      style={place(from, slot)}
    >
      <span className="week__name" aria-hidden={!subject || undefined}>{subject?.name ?? (slot.kind === "class" ? (phone ? slot.label : "") : slot.label)}</span>
      {subject && (cell.room || cell.teacher) && minutes >= 40 && (
        <span className="week__where" aria-hidden>
          {cell.room && <span>{cell.room}</span>}
          {cell.teacher && <span className="week__who">{cell.teacher}</span>}
        </span>
      )}
      <span className="sr-only">{subject ? ", " : ""}{spoken}{flags.length > 0 && `. To check: ${flags.map((f) => curly(f.message)).join(" ")}`}</span>
      {flags.length > 0 && <span aria-hidden className="week__flag" />}
    </button>
  );
};

/** What the mouse, a finger and the keyboard do, the same for the whole week and for one day of it. */
const useGridInput = ({ week, slots, brush, moving, onPick, onPaint, onMove, onClear, onType }: GridProps) => {
  const root = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const press = useRef<{ key: Key; x: number; y: number; last: Key; mode: "fill" | "clear" | "drag" | null; stroke: string } | null>(null);
  const handled = useRef(false);
  const [dragging, setDragging] = useState<{ from: Key; over: Key | null; x: number; y: number; width: number } | null>(null);
  const latest = useRef({ week, brush, onPaint, onMove });
  useEffect(() => { latest.current = { week, brush, onPaint, onMove }; });

  const keyAt = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>("[data-key]")?.dataset.key ?? null : null);

  // Only a mouse or a pen paints by dragging. A finger that drags is scrolling, and a tap is a click like any other.
  const onPointerDown = (event: ReactPointerEvent) => {
    handled.current = false;
    const key = keyAt(event.target);
    if (!key || event.button || event.pointerType === "touch") return;
    press.current = { key, x: event.clientX, y: event.clientY, last: key, mode: null, stroke: `stroke-${performance.now()}` };
    if (!brush || moving) return;
    const mode = week.cells[key]?.subjectId === brush.id ? "clear" : "fill";
    Object.assign(press.current, { mode });
    handled.current = true;
    onPaint(key, mode, press.current.stroke);
  };
  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const held = press.current;
      if (!held) return;
      if (!event.buttons) { press.current = null; setDragging(null); return; }
      const over = keyAt(document.elementFromPoint(event.clientX, event.clientY));
      if (held.mode === "fill" || held.mode === "clear") {
        if (over && over !== held.last && root.current?.contains(document.elementFromPoint(event.clientX, event.clientY))) {
          held.last = over;
          const { week: now, brush: subject } = latest.current;
          if (held.mode === "fill" ? now.cells[over]?.subjectId !== subject?.id : now.cells[over]?.subjectId === subject?.id) latest.current.onPaint(over, held.mode, held.stroke);
        }
        return;
      }
      if (held.mode === null) {
        if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < 6 || latest.current.brush || !latest.current.week.cells[held.key]) return;
        held.mode = "drag";
        handled.current = true;
        const block = root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(held.key)}"]`);
        setDragging({ from: held.key, over, x: event.clientX, y: event.clientY, width: block?.offsetWidth ?? 140 });
        return;
      }
      if (ghost.current) ghost.current.style.transform = `translate(${event.clientX}px, ${event.clientY}px) translate(-50%, -50%)`;
      setDragging((d) => (d && d.over !== over ? { ...d, over } : d));
    };
    const onPointerUp = (event: PointerEvent) => {
      const held = press.current;
      press.current = null;
      if (held?.mode !== "drag") return;
      const over = keyAt(document.elementFromPoint(event.clientX, event.clientY));
      setDragging(null);
      if (event.type === "pointerup" && over && over !== held.key) latest.current.onMove(held.key, over);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  const onClick = (event: MouseEvent) => {
    const key = keyAt(event.target);
    // A drag has already done its work by the time the click arrives.
    if (handled.current) { handled.current = false; return; }
    if (!key) return;
    if (moving) return key === moving ? onPick(key) : onMove(moving, key);
    if (brush) return onPaint(key, week.cells[key]?.subjectId === brush.id ? "clear" : "fill", `tap-${performance.now()}`);
    onPick(key);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const key = keyAt(event.target);
    if (!key || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End") {
      const to = step(key, event.key, slots, week);
      event.preventDefault();
      event.stopPropagation();
      if (to) focusSlot(root.current, to);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      onClear(key);
    } else if (/^\p{L}$/u.test(event.key) && !moving) {
      event.preventDefault();
      event.stopPropagation();
      onType(key, event.key);
    }
  };
  return { root, ghost, dragging, handlers: { onPointerDown, onClick, onKeyDown } };
};

/** Moves the keyboard to a slot, on whichever grid is showing. With no slot in mind, the one it was last on. */
export const focusSlot = (root: ParentNode | null | undefined, key: Key | null) =>
  (root ?? document).querySelector<HTMLElement>(key ? `[data-key="${CSS.escape(key)}"]` : '[data-key][tabindex="0"]')?.focus();

const Ghost = ({ week, drag, at }: { week: WeekDraft; drag: { from: Key; x: number; y: number; width: number }; at: React.Ref<HTMLDivElement> }) => {
  const cell = week.cells[drag.from];
  const subject = subjectOf(week, cell?.subjectId);
  return (
    <div ref={at} aria-hidden data-subject={subject?.colour} className="ghost" style={{ width: drag.width, transform: `translate(${drag.x}px, ${drag.y}px) translate(-50%, -50%)` }}>
      <span className="week__name">{subject?.name}</span>
      <span className="week__where"><span>{cell?.room}</span></span>
    </div>
  );
};

/** One tab stop for the whole grid: the last slot that was used, or the first. */
const useTabStop = (slots: GridSlot[], selected: Key | null, weekday = 1) => {
  const [focused, setFocused] = useState<Key | null>(null);
  const first = keyOf(weekday, (slots.find((s) => s.kind === "class") ?? slots[0]).id);
  const has = (key: Key | null) => key !== null && slots.some((s) => s.id === key.slice(1));
  return { stop: has(focused) ? focused! : has(selected) ? selected! : first, onFocus: (event: React.FocusEvent) => { const key = (event.target as HTMLElement).dataset.key; if (key) setFocused(key); } };
};

/** Five days side by side, drawn like the Week page so it's already familiar when they get there. */
export const EditGrid = (props: GridProps & { className?: string }) => {
  const { week, slots, clock24, selected, brush, moving, landing, className } = props;
  const { root, ghost, dragging, handlers } = useGridInput(props);
  const { stop, onFocus } = useTabStop(slots, selected);
  const { from, to } = spanOf(slots);
  return (
    <div
      ref={root} {...handlers} onFocus={onFocus} role="group" aria-label="Your week"
      data-subject={brush?.colour} data-brush={brush ? "" : undefined} data-moving={moving || dragging ? "" : undefined} data-landing={landing ? "" : undefined}
      className={cx("week week--edit", className)} style={{ "--long": to - from } as CSSProperties}
    >
      <div className="week__times" aria-hidden>
        <div className="week__head" />
        <div className="week__column">
          {slots.map((s) => (
            <span key={s.id} className={cx("week__time", s.kind !== "class" && "week__time--gap")} style={place(from, s)}>{s.kind === "class" ? listTime(s.start, clock24) : s.label}</span>
          ))}
        </div>
      </div>
      {DAYS.map((day) => (
        <section key={day.weekday} className="week__day" aria-label={day.name}>
          <h2 className="week__head"><span className="font-medium">{day.name}</span></h2>
          <div className="week__column">
            {slots.map((slot) => {
              const key = keyOf(day.weekday, slot.id);
              return <Slot key={key} day={day} slot={slot} from={from} focusable={stop === key} {...{ week, clock24, selected, moving: dragging?.from ?? moving }} />;
            })}
          </div>
        </section>
      ))}
      {dragging && <Ghost week={week} drag={dragging} at={ghost} />}
    </div>
  );
};

/** On a phone: the whole week in miniature, and the day you're on underneath. Swipe or press to change days. */
export const EditPager = (props: GridProps & { weekday: number; onWeekday: (weekday: number) => void }) => {
  const { week, slots, clock24, selected, brush, moving, landing, weekday, onWeekday } = props;
  const { root, handlers } = useGridInput(props);
  const { stop, onFocus } = useTabStop(slots, selected, weekday);
  const { from, to } = spanOf(slots);
  const scroller = useRef<HTMLDivElement>(null);
  const seen = useRef(weekday);
  const breaks = useMemo(() => slots.filter((s) => s.kind === "break"), [slots]);

  useLayoutEffect(() => { const el = scroller.current; el?.scrollTo({ left: (seen.current - 1) * el.clientWidth, behavior: "instant" }); }, []);
  useEffect(() => {
    const el = scroller.current;
    if (!el || seen.current === weekday) return;
    seen.current = weekday;
    el.scrollTo({ left: (weekday - 1) * el.clientWidth, behavior: "smooth" });
  }, [weekday]);
  const onScroll = () => {
    const el = scroller.current;
    if (!el?.clientWidth) return;
    const nearest = Math.round(el.scrollLeft / el.clientWidth) + 1;
    // Only once it's nearly there, so choosing Friday from Monday doesn't stop to announce the days between.
    if (nearest === seen.current || Math.abs(el.scrollLeft / el.clientWidth + 1 - nearest) > 0.06) return;
    seen.current = nearest;
    onWeekday(nearest);
  };
  return (
    <div
      ref={root} {...handlers} onFocus={onFocus} role="group" aria-label="Your week"
      data-subject={brush?.colour} data-brush={brush ? "" : undefined} data-moving={moving ? "" : undefined} data-landing={landing ? "" : undefined}
      className="week--edit"
    >
      <MiniTabs week={week} slots={slots} weekday={weekday} onWeekday={onWeekday} />
      <div ref={scroller} id="edit-days" className="pager" onScroll={onScroll}>
        {DAYS.map((day) => (
          <section key={day.weekday} role="tabpanel" aria-label={day.name} className="pager__page" inert={day.weekday !== weekday || undefined}>
            <div className="week week--one" style={{ "--long": to - from } as CSSProperties}>
              <div className="week__times" aria-hidden>
                <div className="week__column">
                  {slots.filter((s) => s.kind === "class").map((s) => <span key={s.id} className="week__time" style={place(from, s)}>{listTime(s.start, clock24)}</span>)}
                </div>
              </div>
              <div className="week__column">
                {slots.map((slot) => {
                  const key = keyOf(day.weekday, slot.id);
                  return <Slot key={key} phone day={day} slot={slot} from={from} focusable={stop === key} {...{ week, clock24, selected, moving }} />;
                })}
                {breaks.filter((s) => !canFill(s, week, keyOf(day.weekday, s.id))).map((s) => <span key={s.id} aria-hidden className="week__break" style={place(from, s)}>{s.label}</span>)}
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
