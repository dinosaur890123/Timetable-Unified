"use client";

import { CornerDownLeft } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { addTask, removeTask, useDayContext } from "@/lib/client/app";
import { useMinute, useToday } from "@/lib/client/clock";
import { relativeDay } from "@/lib/client/format";
import { parseTask } from "@/lib/client/parse-task";
import { resolveDay } from "@/lib/timetable/engine";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { Dialog } from "../ui/Modal";
import { toast } from "../ui/Toast";
import { closeQuickAdd, useQuickAdd } from "./quick-add-state";
import { DueChip, SubjectChip, type Due } from "./TaskFields";

/**
 * One line to add a task. It reads the subject and the date out of what's typed and shows what it understood underneath, where
 * either can be changed before pressing Enter.
 */
export const QuickAdd = ({ subjectId = null, autoFocus, onAdded, quiet }: { subjectId?: string | null; autoFocus?: boolean; onAdded?: () => void; /** Hides the row underneath until there's something in the box. */ quiet?: boolean }) => {
  const context = useDayContext();
  const date = useToday();
  const minutes = useMinute();
  const [text, setText] = useState("");
  // Undefined follows what's typed. Anything else was chosen by hand. Choosing none means the word wasn't meant that way, so it goes
  // back into the task. Choosing a different one doesn't.
  const [subject, setSubject] = useState<string | null | undefined>(subjectId ?? undefined);
  const [due, setDue] = useState<Due | undefined>();
  const input = useRef<HTMLInputElement>(null);

  const parsed = useMemo(
    () => parseTask(text, context, { date, minutes }, [...(subject === null ? (["subject"] as const) : []), ...(due && !due.due ? (["due"] as const) : [])]),
    [text, context, date, minutes, subject, due],
  );
  const chosen = subject === undefined ? parsed.subject : (parsed.subject && subject === subjectId ? parsed.subject : (context.timetable?.subjects.find((s) => s.id === subject) ?? null));
  // A date on its own is tied to the lesson that day, if the subject was chosen by hand.
  const when: Due = due ?? { due: parsed.due, dueSlotId: parsed.dueSlotId ?? (parsed.due && chosen ? (resolveDay(context, parsed.due).slots.find((s) => s.lesson?.subjectId === chosen.id)?.id ?? null) : null) };
  const ready = text.trim().length > 0 && parsed.title.length > 0;
  const example = context.timetable?.subjects.some((s) => /^math/i.test(s.name)) ? "maths worksheet fri" : "worksheet fri";

  const add = () => {
    if (!ready) return;
    const made = addTask({ title: parsed.title.slice(0, 140), subjectId: chosen?.id ?? null, ...when });
    setText("");
    setSubject(subjectId ?? undefined);
    setDue(undefined);
    input.current?.focus();
    toast(when.due ? `Added for ${relativeDay(when.due, date).replace(/^T/, "t")}` : "Task added", { action: { label: "Undo", run: () => removeTask(made) } });
    onAdded?.();
  };

  const open = !quiet || text.length > 0;
  return (
    <form onSubmit={(e) => { e.preventDefault(); add(); }}>
      <div className="flex items-center gap-2 rounded-block border border-edge bg-raised pr-2 pl-4 transition-colors duration-150 focus-within:border-accent-ink">
        <input
          ref={input} value={text} onChange={(e) => setText(e.target.value)} data-autofocus={autoFocus || undefined} maxLength={200} aria-label="New task"
          placeholder={`Add a task, like “${example}”`} autoComplete="off" enterKeyHint="done"
          className="h-12 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-fg-3 max-md:text-base"
        />
        <Button type="submit" size="sm" variant={ready ? "primary" : "ghost"} disabled={!ready} aria-label="Add task" className={cx(!ready && "opacity-0!")}>
          Add <CornerDownLeft size={14} aria-hidden className="max-md:hidden" />
        </Button>
      </div>
      <div className={cx("grid transition-[grid-template-rows,opacity] duration-200", open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0")} inert={!open || undefined}>
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 px-0.5 pt-3 pb-1">
            <span className={cx("max-w-full truncate pr-1 pl-3.5 font-medium max-md:basis-full", !ready && "text-fg-3")} aria-live="polite">{ready ? parsed.title : "Task"}</span>
            <SubjectChip value={chosen?.id ?? null} onChange={setSubject} />
            <DueChip value={when} subject={chosen} onChange={setDue} />
          </div>
        </div>
      </div>
    </form>
  );
};

/** The same box, from anywhere. */
export const QuickAddDialog = () => {
  const { open, subjectId } = useQuickAdd();
  return (
    <Dialog open={open} onClose={closeQuickAdd} title="New task" width="34rem">
      <QuickAdd key={`${subjectId}`} subjectId={subjectId} autoFocus onAdded={closeQuickAdd} />
    </Dialog>
  );
};
