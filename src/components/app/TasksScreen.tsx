"use client";

import { ChevronRight, Trash2 } from "lucide-react";
import { AnimatePresence, domMax, LazyMotion, MotionConfig } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Task } from "@/lib/api/contract";
import { removeTask, restoreTask, setTaskDone, updateTask, useBundle, useDayContext } from "@/lib/client/app";
import { useMinute, useToday } from "@/lib/client/clock";
import { plural } from "@/lib/client/format";
import { doneTasks, dueStart, groupTasks, isOverdue, type TaskGroup } from "@/lib/client/tasks";
import { ARC_PATHS } from "../ring/arcs";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/Choices";
import { cx } from "../ui/cx";
import { Field, Input, Textarea } from "../ui/Field";
import { EmptyState, PageHeader } from "../ui/Page";
import { toast } from "../ui/Toast";
import { QuickAdd } from "./QuickAdd";
import { SubjectDot } from "./SubjectTile";
import { DueChip, sayDue, SubjectChip, type Due } from "./TaskFields";
import "./tasks.css";

/** How long a finished task stays where it was, so it can be seen to finish. */
const LINGER = 720;
const FOLD = { duration: 0.22, ease: [0.2, 0.8, 0.2, 1] as const };

const remove = (task: Task) => {
  removeTask(task);
  toast("Task deleted", { action: { label: "Undo", run: () => restoreTask(task) } });
};

const Editor = ({ task, onClose }: { task: Task; onClose: () => void }) => {
  const { timetable } = useBundle();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const [subjectId, setSubjectId] = useState(task.subjectId);
  const [due, setDue] = useState<Due>({ due: task.due, dueSlotId: task.dueSlotId });
  const subject = timetable?.subjects.find((s) => s.id === subjectId) ?? null;
  const save = () => {
    const next = { title: title.trim() || task.title, notes: notes.trim(), subjectId, ...due };
    if (Object.entries(next).some(([key, value]) => task[key as keyof Task] !== value)) updateTask(task, next);
    onClose();
  };
  return (
    <form
      className="grid gap-4 rounded-block bg-wash px-4 pt-4 pb-3"
      onSubmit={(e) => { e.preventDefault(); save(); }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } }}
    >
      <Field label="Task" hideLabel><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} autoFocus className="font-medium" /></Field>
      <Field label="Notes" hideLabel><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Notes" /></Field>
      <div className="flex flex-wrap items-center gap-2">
        <SubjectChip value={subjectId} onChange={(id) => { setSubjectId(id); setDue((d) => ({ ...d, dueSlotId: null })); }} />
        <DueChip value={due} subject={subject} onChange={setDue} />
      </div>
      <div className="flex items-center gap-2">
        <Button type="submit" variant="primary" size="sm">Save</Button>
        <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
        <Button variant="ghost" size="sm" className="ml-auto text-danger! hover:text-danger!" icon={<Trash2 size={15} />} onClick={() => { onClose(); remove(task); }}>Delete</Button>
      </div>
    </form>
  );
};

const Line = ({ task, group, editing, onEdit, onDone }: { task: Task; group: TaskGroup["id"] | "done"; editing: boolean; onEdit: (id: string | null) => void; onDone: (task: Task, done: boolean) => void }) => {
  const context = useDayContext();
  const { timetable } = useBundle();
  const date = useToday();
  const minutes = useMinute();
  const subject = timetable?.subjects.find((s) => s.id === task.subjectId);
  const done = Boolean(task.doneAt);
  const late = !done && isOverdue(context, task, { date, minutes });
  // Under "Today" the day goes without saying, so it's only the class.
  const said = sayDue(context, { due: task.due, dueSlotId: task.dueSlotId }, date);
  const due = said && (group === "today" || group === "tomorrow") ? (said.split(", ")[1] ?? null) : said;
  return (
    <m.li layout="position" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={FOLD} className="task">
      {editing ? (
        <div className="py-2"><Editor task={task} onClose={() => onEdit(null)} /></div>
      ) : (
        <div className="task__row">
          <Checkbox round checked={done} onChange={(on) => onDone(task, on)} label={`Done: ${task.title}`} className="mt-3.25" />
          <button type="button" onClick={() => onEdit(task.id)} className="task__open" aria-label={`Edit ${task.title}`}>
            <span className="task__text">
              <span className={cx("task__title", done && "task__title--done")}><span>{task.title}</span></span>
              {task.notes && <span className="task__notes">{task.notes}</span>}
            </span>
            <span className="task__meta">
              {subject && <span className="flex min-w-0 items-center gap-2"><SubjectDot colour={subject.colour} /><span className="truncate">{subject.name}</span></span>}
              {due && <span className={cx("shrink-0 tabular-nums", late && "text-danger")}>{due}</span>}
            </span>
          </button>
        </div>
      )}
    </m.li>
  );
};

/** Everything's done. The five arcs light one by one, if it was the last tick that did it. */
const AllDone = ({ lit }: { lit: boolean }) => (
  <EmptyState
    title={lit ? "That’s everything" : "Nothing to do"}
    art={
      <svg viewBox="4 4 40 40" width="72" height="72" aria-hidden className={cx("alldone", lit && "alldone--lit")}>
        <g fill="none" strokeWidth="4.6" strokeLinecap="round">
          {ARC_PATHS.map((d) => <path key={d} d={d} stroke="var(--wash-2)" />)}
          {ARC_PATHS.map((d, i) => <path key={d} d={d} className="alldone__arc" style={{ animationDelay: `${i * 90}ms` }} />)}
        </g>
      </svg>
    }
  >
    {lit ? "Every task on your list is done." : "Homework, forms to bring back, things to remember. Type them in above, with the subject and the day if you like."}
  </EmptyState>
);

/** The only page that needs motion's layout animations, so the only one that loads them. */
export const TasksScreen = () => (
  <LazyMotion features={domMax} strict>
    <MotionConfig reducedMotion="user"><Tasks /></MotionConfig>
  </LazyMotion>
);

const Tasks = () => {
  const { tasks } = useBundle();
  const date = useToday();
  const [editing, setEditing] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [finishing, setFinishing] = useState<ReadonlySet<string>>(new Set());
  const [finished, setFinished] = useState(false);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const doneId = useId();
  useEffect(() => {
    const all = timers.current;
    return () => all.forEach(clearTimeout);
  }, []);

  const context = useDayContext();
  const groups = useMemo(() => groupTasks(tasks, date, finishing, (t) => dueStart(context, t)), [tasks, date, finishing, context]);
  const done = useMemo(() => doneTasks(tasks, finishing), [tasks, finishing]);
  const open = tasks.filter((t) => !t.doneAt);
  const urgent = groups.filter((g) => g.id === "overdue" || g.id === "today").flatMap((g) => g.tasks).filter((t) => !t.doneAt).length;

  const onDone = (task: Task, on: boolean) => {
    setTaskDone(task, on);
    if (!on) return setFinishing((s) => new Set([...s].filter((id) => id !== task.id)));
    if ("vibrate" in navigator) navigator.vibrate(8);
    setFinished(open.length === 1);
    setFinishing((s) => new Set([...s, task.id]));
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setFinishing((s) => new Set([...s].filter((id) => id !== task.id)));
    }, LINGER);
    timers.current.add(timer);
    toast("Task done", { action: { label: "Undo", run: () => setTaskDone({ ...task, doneAt: null }, false) } });
  };

  const line = (task: Task, group: TaskGroup["id"] | "done") => <Line key={task.id} task={task} group={group} editing={editing === task.id} onEdit={setEditing} onDone={onDone} />;
  return (
    <div className="wrap">
      <PageHeader className="mb-6 max-md:mb-4" title="Tasks" subtitle={urgent ? `${urgent} due today${groups[0]?.id === "overdue" ? " or overdue" : ""}` : open.length ? `${plural(open.length, "task")} to do, nothing due today` : "Homework and things to remember"} />
      <div className="max-w-[44rem]">
        <QuickAdd quiet />
        <div className="mt-6">
          <AnimatePresence initial={false}>
            {groups.map((group) => (
              <m.section key={group.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={FOLD} className="mb-7">
                <h2 className={cx("mb-1 text-small font-medium", group.id === "overdue" ? "text-danger" : "text-fg-3")}>{group.title}</h2>
                <ul><AnimatePresence initial={false}>{group.tasks.map((t) => line(t, group.id))}</AnimatePresence></ul>
              </m.section>
            ))}
          </AnimatePresence>
          {!groups.length && <AllDone lit={finished} />}
          {done.length > 0 && (
            <m.section layout="position" transition={FOLD}>
              <button type="button" onClick={() => setShowDone((s) => !s)} aria-expanded={showDone} aria-controls={doneId} className="press -ml-1.5 flex h-10 items-center gap-1.5 rounded-lg px-1.5 text-small font-medium text-fg-3 hover:text-fg">
                <ChevronRight size={15} aria-hidden className={cx("transition-transform duration-200", showDone && "rotate-90")} />
                {done.length} done
              </button>
              <ul id={doneId}>{showDone && done.slice(0, 50).map((t) => line(t, "done"))}</ul>
            </m.section>
          )}
        </div>
      </div>
    </div>
  );
};

export const TasksSkeleton = () => (
  <div className="wrap" aria-hidden>
    <div className="mb-6 max-md:mb-4"><span className="skeleton block h-10 w-28 rounded-chip bg-wash-2 max-md:h-9" /><span className="skeleton mt-1 block h-5.5 w-44 rounded-chip bg-wash" /></div>
    <div className="max-w-[44rem]">
      <span className="skeleton block h-12.5 rounded-block bg-wash" />
      <div className="mt-10 grid gap-5">{Array.from({ length: 5 }, (_, i) => <span key={i} className="skeleton block h-5 rounded-chip bg-wash" style={{ width: `${70 - i * 9}%` }} />)}</div>
    </div>
  </div>
);
