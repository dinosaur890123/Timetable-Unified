"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Task } from "@/lib/api/contract";
import { setTaskDone, useBundle, useDayContext, usePrefs } from "@/lib/client/app";
import { secondsUntil, useMinute, useNow, useToday } from "@/lib/client/clock";
import { nameOf, nowIn, roomOf, scrubFocus, stepDay, type Focus, type TodayView } from "@/lib/client/day";
import { curly, duration, longDate, sayRoom, sayTime } from "@/lib/client/format";
import { tasksOn } from "@/lib/client/tasks";
import { Moments } from "../moments/Moments";
import { DayRing } from "../ring/DayRing";
import { dropScrub, scrubbedTo, useScrub } from "../ring/scrub";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/Choices";
import { cx } from "../ui/cx";
import { IconButton } from "../ui/IconButton";
import { useMedia } from "../ui/useMedia";
import { Announcements } from "./Announcements";
import { Countdown } from "./Countdown";
import { DayList } from "./DayList";
import { GapNotice } from "./GapNotice";
import { useHotkeys } from "./hotkeys";
import { SubjectDot } from "./SubjectTile";
import { setUi } from "./ui-state";
import { useTodayView } from "./use-day";
import "./today.css";

/** The words in the ring. The big one shrinks to fit when it isn't a time. */
const FocusWords = ({ focus, late = false }: { focus: Focus; /** The last bell has only just gone: let it have its moment first. */ late?: boolean }) => {
  const text = "text" in focus.big ? focus.big.text : null;
  const size = text && text.length > 5 ? Math.max(9, 104 / text.length) : undefined;
  const long = useNow((t) => "until" in focus.big && secondsUntil(focus.big.until, t) >= 3600);
  return (
    <div className={cx("focus", late && "focus--late")} key={focus.key.startsWith("scrub") ? "scrub" : focus.key}>
      <p className="focus__above">{focus.above}</p>
      <p className="focus__big" style={size || long ? ({ "--big": size ?? 18 } as React.CSSProperties) : undefined}>
        {"until" in focus.big ? <Countdown until={focus.big.until} /> : focus.spoken && focus.spoken !== text ? <><span aria-hidden>{text}</span><span className="sr-only">{focus.spoken}</span></> : text}
      </p>
      <p className="focus__below">{focus.below ?? " "}</p>
    </div>
  );
};

const RingWords = ({ view, clock24 }: { view: TodayView; clock24: boolean }) => {
  // To the minute, which is as fine as anyone can drag it.
  const at = useScrub((m) => (m === null ? null : Math.floor(m)));
  const late = view.ring.kind === "rest" && view.ring.bell === view.now.minutes;
  return <FocusWords late={late && at === null} focus={at === null ? view.focus : scrubFocus(view.blocks, view.known, at, clock24)} />;
};

const LooseTasks = ({ tasks, title }: { tasks: Task[]; title: string }) => {
  const { timetable } = useBundle();
  if (!tasks.length) return null;
  return (
    <section className="mt-6 border-t border-line pt-5">
      <h2 className="text-small font-medium text-fg-3">{title}</h2>
      <ul className="mt-1">
        {tasks.map((task) => {
          const subject = timetable?.subjects.find((s) => s.id === task.subjectId);
          return (
            <li key={task.id} className="flex min-h-11 items-center gap-3">
              <Checkbox round checked={Boolean(task.doneAt)} onChange={(done) => setTaskDone(task, done)} label={`Done: ${task.title}`} />
              <span className={cx("min-w-0 flex-1 [overflow-wrap:anywhere]", task.doneAt && "text-fg-3 line-through")}>{task.title}</span>
              {subject && <span className="flex shrink-0 items-center gap-2 text-small text-fg-3"><SubjectDot colour={subject.colour} />{subject.name}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

const HINTED = "synchron:dragged";
/** Says the ring can be dragged, until it has been. */
const useDragHint = () => {
  // This page is only ever drawn in the browser, once there's a bundle, so it can ask straight away.
  const [show, setShow] = useState<"yes" | "fading" | "no">(() => {
    try {
      return localStorage.getItem(HINTED) ? "no" : "yes";
    } catch {
      return "no";
    }
  });
  const learned = useCallback(() => {
    // It fades but keeps its place, so nothing moves under someone's finger. Next time it isn't there at all.
    setShow((s) => (s === "yes" ? "fading" : s));
    try {
      localStorage.setItem(HINTED, "1");
    } catch {
      // It'll be said again next time.
    }
  }, []);
  return [show, learned] as const;
};

export const TodayScreen = () => {
  const view = useTodayView();
  const context = useDayContext();
  const { tasks, announcements } = useBundle();
  const { clock24, ambient } = usePrefs();
  const today = useToday();
  const minute = useMinute();
  const [unfolded, setUnfolded] = useState(false);
  const [hint, learned] = useDragHint();
  // On a phone there isn't room for what's been and gone.
  const small = useMedia("(max-width: 767px)");
  const { shown, blocks, known, live, away } = view;

  // A chosen day is for now, not for next time.
  useEffect(() => () => { setUi({ day: null }); dropScrub(); }, []);
  useEffect(() => { setUi({ day: null }); }, [today]);

  const step = (by: 1 | -1) => {
    const to = stepDay(context, shown.date, by);
    if (!to) return;
    dropScrub();
    // Stepping back onto the day it would be showing anyway is just coming back.
    setUi({ day: to });
  };
  const back = () => { dropScrub(); setUi({ day: null }); };
  useHotkeys({ ArrowLeft: () => step(-1), ArrowRight: () => step(1), Escape: back });

  const slots = useMemo(() => new Set(blocks.flatMap((b) => b.ids)), [blocks]);
  const due = useMemo(() => tasksOn(tasks, shown.date, slots), [tasks, shown.date, slots]);
  const onToday = useMemo(() => (shown.date === today ? [] : tasksOn(tasks, today, new Set()).loose), [tasks, shown.date, today]);

  const describe = (at: number | null) => {
    const minutes = at ?? (live ? minute : null);
    if (minutes === null) return `${longDate(shown.date)}, first bell ${blocks[0] ? sayTime(blocks[0].start, clock24) : ""}`;
    const now = nowIn(blocks, minutes, known);
    const block = now.block ?? now.next;
    const what = now.phase === "after" ? "after school" : now.phase === "gap" || now.phase === "before" ? `next is ${block ? nameOf(block, known) : ""}` : block ? nameOf(block, known) : "";
    const left = at === null && now.until !== null ? `, ${duration(now.until - minutes)} left` : "";
    return `${sayTime(minutes, clock24)}, ${what}${roomOf(block) ? `, ${sayRoom(roomOf(block)!)}` : ""}${left}`;
  };

  const away2 = away || view.state === "other";
  return (
    <div className="wrap today">
      <Moments view={view} />
      <header className="today__head">
        <div className="min-w-0">
          <h1 className="text-title font-semibold text-balance max-md:text-[1.75rem] max-md:leading-8.5">{view.title}</h1>
          <p className="mt-1 text-fg-2 tabular-nums">{view.subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 pt-1 max-md:-mr-2">
          {away2 && <Button size="sm" variant="ghost" onClick={back} className="mr-1">Today</Button>}
          <IconButton label="Previous day" keys="←" onClick={() => step(-1)}><ChevronLeft size={20} /></IconButton>
          <IconButton label="Next day" keys="→" onClick={() => step(1)}><ChevronRight size={20} /></IconButton>
        </div>
      </header>

      <div className="today__ring">
        <DayRing
          ring={view.ring} through={blocks.length ? { blocks, known } : undefined} date={today} still={!ambient}
          describe={describe} onDragged={learned}
        >
          <RingWords view={view} clock24={clock24} />
        </DayRing>
        {hint !== "no" && blocks.length > 0 && <p className={cx("today__hint", hint === "fading" && "opacity-0")}>Drag the ring to look through the day</p>}
      </div>

      <div className="today__day" key={shown.date}>
        {shown.date === today && !away && <Announcements items={announcements} className="mb-5" />}
        {view.heading && (
          <div className="mb-3">
            <h2 className="text-heading font-semibold">{view.heading.title}</h2>
            <p className="text-small text-fg-3 tabular-nums">{view.heading.detail}</p>
          </div>
        )}
        {shown.status === "school" && shown.label && (
          <p className="mb-4 flex gap-2.5">
            <span aria-hidden className="mt-[0.4375rem] size-2 shrink-0 rounded-full bg-accent" />
            <span className="text-pretty"><span className="font-medium">{curly(shown.label)}.</span>{shown.altered && <span className="text-fg-2"> The bells are different.</span>}</span>
          </p>
        )}
        <GapNotice view={view} className="mb-5" />
        {blocks.length > 0 ? (
          <DayList blocks={blocks} known={known} minutes={live ? minute : shown.date === today ? 24 * 60 : null} clock24={clock24} tasks={due.bySlot} fold={small && live && !unfolded} onUnfold={() => setUnfolded(true)} />
        ) : (
          <p className="text-fg-2">{shown.status === "off" ? "No school." : view.state === "unknown" ? "The next term dates aren’t here yet." : "Nothing on."}</p>
        )}
        <LooseTasks tasks={due.loose} title={shown.date === today ? "Also due today" : `Due ${view.heading?.title === "Tomorrow" ? "tomorrow" : "that day"}`} />
        <LooseTasks tasks={onToday} title="Due today" />
      </div>
    </div>
  );
};

/** Whether the ring is being dragged, for anything that should stay out of the way. */
export const isScrubbing = () => scrubbedTo() !== null;

export const TodaySkeleton = () => (
  <div className="wrap today" aria-hidden>
    <header className="today__head"><div><span className="skeleton block h-9 w-40 rounded-chip bg-wash-2 max-md:h-8" /><span className="skeleton mt-2 block h-5 w-32 rounded-chip bg-wash" /></div></header>
    <div className="today__ring"><div className="dial" /></div>
    <div className="today__day">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex h-15 items-center gap-3.5"><span className="skeleton block h-4 w-10 rounded-chip bg-wash" /><span className="skeleton block size-9 rounded-control bg-wash-2" /><span className="skeleton block h-4 w-36 rounded-chip bg-wash-2" /></div>
      ))}
    </div>
  </div>
);
