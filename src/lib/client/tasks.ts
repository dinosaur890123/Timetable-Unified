import type { Task } from "@/lib/api/contract";
import { resolveDay, type Context } from "@/lib/timetable/engine";
import { addDays, weekdayOf } from "@/lib/timetable/time";
import type { Lesson } from "@/lib/timetable/types";

/** Sorting out the task list. Pure. */

export type TaskGroup = { id: "overdue" | "today" | "tomorrow" | "week" | "next-week" | "later" | "someday"; title: string; tasks: Task[] };

const order = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
/** By day, then by the class it's for, then by when it was written down. Things due any time that day come after the classes. */
const byDue = (startOf: (task: Task) => number | null) => (a: Task, b: Task) =>
  order(a.due ?? "9", b.due ?? "9") || order(startOf(a) ?? 1e4, startOf(b) ?? 1e4) || order(a.createdAt, b.createdAt);

const groupOf = (task: Task, today: string): TaskGroup["id"] => {
  if (!task.due) return "someday";
  if (task.due < today) return "overdue";
  if (task.due === today) return "today";
  if (task.due === addDays(today, 1)) return "tomorrow";
  const sunday = addDays(today, 7 - weekdayOf(today));
  if (task.due <= sunday) return "week";
  return task.due <= addDays(sunday, 7) ? "next-week" : "later";
};

const TITLES: Record<TaskGroup["id"], string> = {
  overdue: "Overdue", today: "Today", tomorrow: "Tomorrow", week: "Later this week", "next-week": "Next week", later: "Later", someday: "No date",
};

/** `keep` holds a task where it is for a moment after it's ticked off, so it can be seen to finish. */
export const groupTasks = (tasks: Task[], today: string, keep: ReadonlySet<string> = new Set(), startOf: (task: Task) => number | null = () => null): TaskGroup[] => {
  const open = tasks.filter((t) => !t.doneAt || keep.has(t.id)).sort(byDue(startOf));
  return (Object.keys(TITLES) as TaskGroup["id"][])
    .map((id) => ({ id, title: TITLES[id], tasks: open.filter((t) => groupOf(t, today) === id) }))
    .filter((g) => g.tasks.length > 0);
};

export const doneTasks = (tasks: Task[], keep: ReadonlySet<string> = new Set()) =>
  tasks.filter((t) => t.doneAt && !keep.has(t.id)).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));

type Slot = { id: string; ids?: string[]; start: number; lesson: Lesson | null };

/**
 * The class a task belongs to on the day it's due. It remembers a slot, but a timetable can be replaced or its weeks swapped after a
 * task was written down, so a slot only counts while the task's own subject is in it. Otherwise it goes with that subject's
 * lesson that day, and if there isn't one it's only due that day.
 */
export const slotFor = <S extends Slot>(task: Pick<Task, "subjectId" | "dueSlotId">, slots: S[]): S | null => {
  const kept = task.dueSlotId ? slots.find((s) => s.id === task.dueSlotId || s.ids?.includes(task.dueSlotId!)) : undefined;
  if (!task.subjectId) return kept ?? null;
  return kept?.lesson?.subjectId === task.subjectId ? kept : (slots.find((s) => s.lesson?.subjectId === task.subjectId) ?? null);
};

/** What's due on one day: with a class, by its slot's id, or just that day. */
export const tasksOn = (tasks: Task[], date: string, slots: Slot[]) => {
  const bySlot = new Map<string, Task[]>();
  const loose: Task[] = [];
  for (const task of tasks.filter((t) => t.due === date).sort((a, b) => order(a.createdAt, b.createdAt))) {
    const slot = slotFor(task, slots);
    if (slot) bySlot.set(slot.id, [...(bySlot.get(slot.id) ?? []), task]);
    else loose.push(task);
  }
  return { bySlot, loose };
};

/** The class a task is for, or null when it's only due that day. */
export const dueSlot = (context: Context, task: Pick<Task, "due" | "subjectId" | "dueSlotId">) => (task.due && task.dueSlotId ? slotFor(task, resolveDay(context, task.due).slots) : null);
export const dueStart = (context: Context, task: Task) => dueSlot(context, task)?.start ?? null;

export const isOverdue = (context: Context, task: Task, now: { date: string; minutes: number }) => {
  if (!task.due || task.doneAt) return false;
  if (task.due !== now.date) return task.due < now.date;
  const start = dueStart(context, task);
  return start !== null && now.minutes >= start;
};
