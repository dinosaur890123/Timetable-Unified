import type { Task } from "@/lib/api/contract";
import { resolveDay, type Context } from "@/lib/timetable/engine";
import { addDays, weekdayOf } from "@/lib/timetable/time";
import type { Subject } from "@/lib/timetable/types";
import { nameOf, roomOf, toBlocks, weekLabel, type Block } from "./day";
import { listTime, longDate, relativeDay, sayRoom } from "./format";
import { namesFor, nextLessonOf, parseTask, type ParsedTask } from "./parse-task";

/** What the search box finds. Pure: it says what each result is, and the box decides what pressing it does. */

export type Result = { id: string; label: string; detail?: string; colour?: number } & (
  | { kind: "page"; href: string }
  | { kind: "day"; date: string }
  | { kind: "lesson"; date: string; block: Block }
  | { kind: "subject"; subjectId: string }
  | { kind: "task"; task: Task }
  | { kind: "add-task"; parsed: ParsedTask }
  | { kind: "action"; action: string }
);
export type ResultGroup = { title: string; results: Result[] };

type Place = { href: string; label: string; words?: string };
type Action = { id: string; label: string; words?: string; detail?: string };
type Sources = { context: Context; tasks: Task[]; now: { date: string; minutes: number }; clock24: boolean; places: Place[]; actions: Action[] };

const FILLER = /^(?:what(?:'|’)?s|what is|what do i have|do i have|whats|show(?: me)?|when(?:'|’)?s|when is|where(?:'|’)?s|where is|who(?:'|’)?s|go to|open)\s+/i;
const tidy = (text: string) => text.toLowerCase().replace(FILLER, "").replace(/^(?:on|my|the|in|room)\s+/, "").replace(/[?.!]+$/, "").replace(/\s+/g, " ").trim();

const DAYS: [RegExp, number][] = [[/^mon(day)?$/, 1], [/^tue(s|sday)?$/, 2], [/^wed(s|nesday)?$/, 3], [/^thu(r|rs|rsday)?$/, 4], [/^fri(day)?$/, 5], [/^sat(urday)?$/, 6], [/^sun(day)?$/, 7]];

/** "thursday", "next tue", "tomorrow". Only when that's all that was asked for. */
export const dayAsked = (query: string, today: string): string | null => {
  const text = tidy(query).replace(/^(?:on )/, "");
  if (/^(today|now)$/.test(text)) return today;
  if (/^(tomorrow|tmr|tmrw|tom)$/.test(text)) return addDays(today, 1);
  const next = /^next /.test(text);
  const weekday = DAYS.find(([pattern]) => pattern.test(text.replace(/^(next|this) /, "")))?.[1];
  if (!weekday) return null;
  return next ? addDays(today, 7 - weekdayOf(today) + weekday) : addDays(today, (weekday - weekdayOf(today) + 7) % 7);
};

const starts = (text: string, query: string) => text.toLowerCase().split(/[\s,&/-]+/).some((word) => word.startsWith(query)) || text.toLowerCase().startsWith(query);

/** Every room and teacher a subject has, most common first. */
export const peopleAndPlaces = (context: Context, subjectId: string) => {
  const lessons = context.timetable?.lessons.filter((l) => l.subjectId === subjectId) ?? [];
  const tally = (values: (string | null | undefined)[]) => {
    const counts = new Map<string, number>();
    for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).map(([v]) => v);
  };
  return { teachers: tally(lessons.map((l) => l.teacher)), rooms: tally(lessons.map((l) => l.room)) };
};

const describeSubject = (context: Context, subject: Subject, now: Sources["now"], clock24: boolean) => {
  const { teachers, rooms } = peopleAndPlaces(context, subject.id);
  const next = nextLessonOf(context, subject.id, now);
  return [teachers[0], rooms[0] && sayRoom(rooms[0]), next && `next ${relativeDay(next.date, now.date).replace(/^T/, "t")} at ${listTime(next.start, clock24)}`].filter(Boolean).join(", ");
};

export const search = (query: string, { context, tasks, now, clock24, places, actions }: Sources): ResultGroup[] => {
  const asked = tidy(query);
  const groups: ResultGroup[] = [];
  const add = (title: string, results: Result[]) => { if (results.length) groups.push({ title, results }); };
  const pages = (list: Place[]) => list.map((p): Result => ({ id: `page-${p.href}`, kind: "page", label: p.label, href: p.href }));
  const does = (list: Action[]) => list.map((a): Result => ({ id: `do-${a.id}`, kind: "action", label: a.label, detail: a.detail, action: a.id }));

  if (!asked) {
    add("Go to", pages(places));
    add("Do", does(actions));
    return groups;
  }

  const date = dayAsked(query, now.date);
  if (date) {
    const day = resolveDay(context, date);
    const blocks = toBlocks(day.slots).filter((b) => b.kind === "class");
    const title = [longDate(date), weekLabel(day)].filter(Boolean).join(", ");
    if (day.status === "school" && blocks.length) {
      add(title, blocks.map((block): Result => ({
        id: `lesson-${block.id}`, kind: "lesson", date, block, colour: block.subject?.colour,
        label: nameOf(block, !day.missingWeek), detail: [listTime(block.start, clock24), roomOf(block) && sayRoom(roomOf(block)!), block.lesson?.teacher].filter(Boolean).join(", "),
      })));
    } else add(title, [{ id: "day", kind: "day", date, label: day.label ?? "No school" }]);
  }

  const words = asked.split(" ");
  const matches = (text: string) => words.every((w) => starts(text, w));
  const subjects = context.timetable?.subjects ?? [];
  const found = subjects.filter((s) => {
    const { teachers, rooms } = peopleAndPlaces(context, s.id);
    return matches([s.name, ...namesFor(s), ...teachers, ...rooms].join(" "));
  });
  add("Subjects", found.slice(0, 6).map((s): Result => ({ id: `subject-${s.id}`, kind: "subject", subjectId: s.id, label: s.name, colour: s.colour, detail: describeSubject(context, s, now, clock24) })));
  add("Go to", pages(places.filter((p) => matches(`${p.label} ${p.words ?? ""}`))));
  add("Do", does(actions.filter((a) => matches(`${a.label} ${a.words ?? ""}`))));
  add("Tasks", tasks.filter((t) => !t.doneAt && matches(t.title)).slice(0, 5).map((task): Result => {
    const subject = subjects.find((s) => s.id === task.subjectId);
    return { id: `task-${task.id}`, kind: "task", task, label: task.title, colour: subject?.colour, detail: task.due ? relativeDay(task.due, now.date) : undefined };
  }));

  if (!date && asked.length > 2) {
    const parsed = parseTask(query.replace(/^(?:add(?: a)?(?: task)?|new task|remind me to|todo)[:\s]+/i, ""), context, now);
    if (parsed.title) add("Add a task", [{ id: "add-task", kind: "add-task", parsed, label: parsed.title, colour: parsed.subject?.colour, detail: [parsed.subject?.name, parsed.due && relativeDay(parsed.due, now.date)].filter(Boolean).join(", ") || undefined }]);
  }
  return groups;
};
