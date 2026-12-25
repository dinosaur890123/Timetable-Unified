import type { Task } from "@/lib/api/contract";
import { resolveDay, type Context } from "@/lib/timetable/engine";
import { addDays, weekdayOf } from "@/lib/timetable/time";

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

/** What's due on one day: tied to a class, or just that day. */
export const tasksOn = (tasks: Task[], date: string, slotIds: Set<string>) => {
  const due = tasks.filter((t) => t.due === date).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const bySlot = new Map<string, Task[]>();
  const loose: Task[] = [];
  for (const task of due) {
    if (task.dueSlotId && slotIds.has(task.dueSlotId)) bySlot.set(task.dueSlotId, [...(bySlot.get(task.dueSlotId) ?? []), task]);
    else loose.push(task);
  }
  return { bySlot, loose };
};

/** The start of the class a task is for, or null when it's only due that day. */
export const dueStart = (context: Context, task: Task) =>
  task.due && task.dueSlotId ? (resolveDay(context, task.due).slots.find((s) => s.id === task.dueSlotId)?.start ?? null) : null;

export const isOverdue = (context: Context, task: Task, now: { date: string; minutes: number }) => {
  if (!task.due || task.doneAt) return false;
  if (task.due !== now.date) return task.due < now.date;
  const start = dueStart(context, task);
  return start !== null && now.minutes >= start;
};
