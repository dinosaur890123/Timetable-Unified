"use client";

import { ChevronDown } from "lucide-react";
import type { CSSProperties } from "react";
import type { Task } from "@/lib/api/contract";
import { setTaskDone } from "@/lib/client/app";
import { nameOf, nowIn, roomOf, type Block } from "@/lib/client/day";
import { listTime, plural, sayRoom } from "@/lib/client/format";
import { useScrub } from "../ring/scrub";
import { Checkbox } from "../ui/Choices";
import { cx } from "../ui/cx";
import { SubjectTile } from "./SubjectTile";
import { openSubject } from "./ui-state";
import "./day-list.css";

type Props = {
  blocks: Block[];
  known: boolean;
  /** Minutes past midnight if this is today, or null. */
  minutes: number | null;
  clock24: boolean;
  tasks?: Map<string, Task[]>;
  /** Folds finished classes into one line, for small screens. */
  fold?: boolean;
  onUnfold?: () => void;
};

/** A task due at the start of a class, under that class. */
const TaskLine = ({ task }: { task: Task }) => (
  <li className="relative z-10 flex items-center gap-2.5 py-1 text-small">
    <Checkbox round checked={Boolean(task.doneAt)} onChange={(done) => setTaskDone(task, done)} label={`Done: ${task.title}`} className="scale-90" />
    <span className={cx("min-w-0 [overflow-wrap:anywhere]", task.doneAt && "line-through opacity-60")}>{task.title}</span>
  </li>
);

const Class = ({ block, known, state, progress, clock24, tasks = [] }: { block: Block; known: boolean; state: "done" | "now" | "ahead"; progress: number; clock24: boolean; tasks?: Task[] }) => {
  const { subject, lesson } = block;
  const name = nameOf(block, known);
  const room = roomOf(block);
  const now = state === "now";
  return (
    <li className="day__row" data-state={state} data-subject={now ? (subject?.colour ?? undefined) : undefined} aria-current={now ? "time" : undefined}>
      {now && <span aria-hidden className={cx("day__fill", !subject && "day__fill--plain")} style={{ "--progress": progress } as CSSProperties} />}
      <span className="day__time">{listTime(block.start, clock24)}</span>
      <SubjectTile colour={subject?.colour} strong={now} className={state === "done" ? "opacity-55" : undefined}>{block.number?.replace("-", "–")}</SubjectTile>
      <span className="day__name">
        {subject ? (
          <button type="button" onClick={() => openSubject(subject.id)} className="day__open">{name}</button>
        ) : (
          <span className={cx("text-lead font-medium", !now && "text-fg-2")}>{name}</span>
        )}
        {lesson?.teacher && <span className="day__teacher">{lesson.teacher}</span>}
      </span>
      {room && <span className={cx("day__room", room.length > 6 && "day__room--long")}>{sayRoom(room) !== room && <span className="sr-only">Room </span>}{room}</span>}
      {tasks.length > 0 && <ul className="day__tasks">{tasks.map((t) => <TaskLine key={t.id} task={t} />)}</ul>}
    </li>
  );
};

const Break = ({ block, state, clock24 }: { block: Block; state: "done" | "now" | "ahead"; clock24: boolean }) => (
  <li className="day__break" data-state={state} aria-current={state === "now" ? "time" : undefined}>
    <span className="day__time">{listTime(block.start, clock24)}</span>
    <span className="day__breakname">
      {block.kind === "home" && (
        <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 shrink-0"><path d="M8 1.5 13.6 4.75v6.5L8 14.5 2.4 11.25v-6.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
      )}
      {block.label}
    </span>
    <span className="day__breaktime">{state === "now" ? "Now" : `${block.end - block.start} min`}</span>
  </li>
);

/** A day as rows: when, what, who, where. */
export const DayList = ({ blocks, known, minutes, clock24, tasks, fold, onUnfold }: Props) => {
  // Dragging the ring moves the filled row. It only renders when that lands on something else.
  const pointed = useScrub((m) => (m === null ? null : (nowIn(blocks, m, known).block?.id ?? "")));
  const scrubbing = pointed !== null;
  const at = minutes === null ? null : nowIn(blocks, minutes, known);
  const stateOf = (block: Block) => {
    if (scrubbing) return pointed === block.id ? "now" : "ahead";
    if (minutes === null) return "ahead";
    return at?.block?.id === block.id ? "now" : block.end <= minutes ? "done" : "ahead";
  };
  const earlier = fold && minutes !== null ? blocks.filter((b) => b.end <= minutes) : [];
  const classes = earlier.filter((b) => b.kind === "class").length;
  const hidden = earlier.length > 1 ? new Set(earlier.map((b) => b.id)) : null;
  return (
    <ol className="day">
      {hidden && (
        <li>
          <button type="button" onClick={onUnfold} className="press -ml-1.5 flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 text-small font-medium text-fg-3 hover:text-fg">
            <ChevronDown size={15} aria-hidden />
            {plural(classes, "earlier class", "earlier classes")}
          </button>
        </li>
      )}
      {blocks.filter((b) => !hidden?.has(b.id)).map((block) =>
        block.kind === "class" ? (
          <Class key={block.id} block={block} known={known} state={stateOf(block)} progress={scrubbing ? 1 : (at?.progress ?? 0)} clock24={clock24} tasks={block.ids.flatMap((id) => tasks?.get(id) ?? [])} />
        ) : (
          <Break key={block.id} block={block} state={stateOf(block)} clock24={clock24} />
        ),
      )}
    </ol>
  );
};
