"use client";

import { Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { messageFor } from "@/lib/client/api";
import { setTaskDone, updateSubject, useBundle, useClock24, useDayContext } from "@/lib/client/app";
import { useMinute, useToday } from "@/lib/client/clock";
import { listTime, relativeDay, sayRoom, sayTime } from "@/lib/client/format";
import { nextLessonOf } from "@/lib/client/parse-task";
import { peopleAndPlaces } from "@/lib/client/search";
import { cycleAt } from "@/lib/client/week";
import { resolveDay } from "@/lib/timetable/engine";
import type { Subject } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/Choices";
import { cx } from "../ui/cx";
import { Field, Input } from "../ui/Field";
import { Sheet, useLast } from "../ui/Modal";
import { toast } from "../ui/Toast";
import { ColourPicker } from "./Pickers";
import { openQuickAdd } from "./quick-add-state";
import { setUi, useUi } from "./ui-state";

const Edit = ({ subject, onDone }: { subject: Subject; onDone: () => void }) => {
  const { timetable } = useBundle();
  const [name, setName] = useState(subject.name);
  const [colour, setColour] = useState(subject.colour);
  const [busy, setBusy] = useState(false);
  const blank = !name.trim();
  const save = async () => {
    if (!timetable || blank) return;
    setBusy(true);
    try {
      await updateSubject(timetable, subject.id, { name: name.trim(), colour });
      onDone();
    } catch (error) {
      toast(messageFor(error), { tone: "danger" });
      setBusy(false);
    }
  };
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label="Name" error={blank ? "It needs a name." : null}><Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
      <div className="grid gap-1.5">
        <span className="text-small font-medium">Colour</span>
        <ColourPicker value={colour} onChange={setColour} className="-ml-1.5" />
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" busy={busy} disabled={blank}>Save</Button>
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
};

/** Where a subject falls in the fortnight: ten days across, the day's classes down. */
const Lessons = ({ subject }: { subject: Subject }) => {
  const context = useDayContext();
  const today = useToday();
  const clock24 = useClock24();
  const weeks = useMemo(() => [...cycleAt(context, today)].sort((a, b) => a.week.localeCompare(b.week)), [context, today]);
  return (
    <div className="grid grid-cols-2 gap-6">
      {weeks.map(({ week, days }) => {
        const lessons = days.flatMap((day) => day.blocks.filter((b) => b.lesson?.subjectId === subject.id).map((block) => ({ day, block })));
        const rows = Math.max(...days.map((d) => d.blocks.filter((b) => b.kind === "class").length), 1);
        return (
          <section key={week}>
            <h3 className="text-small font-medium text-fg-3">Week {week}</h3>
            <div aria-hidden className="mt-2 grid grid-cols-5 gap-[3px]">
              {days.map((day) => (
                <div key={day.key} className="grid gap-[3px]" style={{ gridTemplateRows: `repeat(${rows}, 0.75rem)` }}>
                  {day.blocks.filter((b) => b.kind === "class").map((b) => (
                    <span key={b.id} className={cx("rounded-[3px]", b.lesson?.subjectId === subject.id ? "bg-solid" : "bg-wash-2")} style={{ gridRow: b.ids.length > 1 && b.number?.includes("-") ? "span 2" : undefined }} />
                  ))}
                </div>
              ))}
            </div>
            <ul className="mt-3 grid gap-1 text-small tabular-nums">
              {lessons.map(({ day, block }) => (
                <li key={`${day.key}${block.id}`} className="flex gap-2">
                  <span className="w-8 shrink-0 text-fg-3"><span aria-hidden>{day.name.slice(0, 3)}</span><span className="sr-only">{day.name}</span></span>
                  <span className="w-10 shrink-0">{listTime(block.start, clock24)}</span>
                  <span className="min-w-0 truncate text-fg-2">{block.lesson?.room}</span>
                </li>
              ))}
              {!lessons.length && <li className="text-fg-3">None</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
};

const Fact = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div className="flex gap-4 border-b border-line py-2.5 last:border-0">
    <dt className="w-20 shrink-0 text-fg-3">{name}</dt>
    <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
  </div>
);

const Detail = ({ subject }: { subject: Subject }) => {
  const context = useDayContext();
  const { tasks } = useBundle();
  const date = useToday();
  const minutes = useMinute();
  const clock24 = useClock24();
  const [editing, setEditing] = useState(false);
  const { teachers, rooms } = useMemo(() => peopleAndPlaces(context, subject.id), [context, subject.id]);
  const next = useMemo(() => nextLessonOf(context, subject.id, { date, minutes }), [context, subject.id, date, minutes]);
  const nextRoom = next && resolveDay(context, next.date).slots.find((s) => s.id === next.slotId)?.lesson?.room;
  const mine = tasks.filter((t) => t.subjectId === subject.id && !t.doneAt).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));

  if (editing) return <Edit subject={subject} onDone={() => setEditing(false)} />;
  return (
    <div className="grid gap-7">
      <dl>
        <Fact name="Next">{next ? <span className="tabular-nums">{relativeDay(next.date, date)} at {sayTime(next.start, clock24)}{nextRoom ? `, ${sayRoom(nextRoom)}` : ""}</span> : "Nothing coming up"}</Fact>
        {teachers.length > 0 && <Fact name={teachers.length > 1 ? "Teachers" : "Teacher"}>{teachers.join(", ")}</Fact>}
        {rooms.length > 0 && <Fact name={rooms.length > 1 ? "Rooms" : "Room"}>{rooms.join(", ")}</Fact>}
      </dl>
      <Lessons subject={subject} />
      <section>
        <h3 className="text-small font-medium text-fg-3">Tasks</h3>
        <ul className="mt-1">
          {mine.map((task) => (
            <li key={task.id} className="flex min-h-10 items-center gap-3">
              <Checkbox round checked={false} onChange={() => setTaskDone(task, true)} label={`Done: ${task.title}`} />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{task.title}</span>
              {task.due && <span className="shrink-0 text-small text-fg-3">{relativeDay(task.due, date)}</span>}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" icon={<Plus size={15} />} onClick={() => { setUi({ subject: null }); openQuickAdd(subject.id); }}>Add a task</Button>
          <Button size="sm" icon={<Pencil size={14} />} onClick={() => setEditing(true)}>Name and colour</Button>
        </div>
      </section>
    </div>
  );
};

/** One subject: when it's next, who and where, every lesson, and what's due. */
export const SubjectSheet = () => {
  const id = useUi("subject");
  const { timetable } = useBundle();
  const subject = useLast(timetable?.subjects.find((s) => s.id === id));
  return (
    <Sheet
      open={Boolean(id && subject)} onClose={() => setUi({ subject: null })}
      title={subject && <span className="flex items-baseline gap-3"><span aria-hidden data-subject={subject.colour} className="size-3 shrink-0 translate-y-px rounded-full bg-solid" />{subject.name}</span>}
    >
      {subject && <div data-subject={subject.colour}><Detail key={subject.id} subject={subject} /></div>}
    </Sheet>
  );
};
