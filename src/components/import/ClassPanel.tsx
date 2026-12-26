"use client";

import { Check, ChevronDown, Maximize2, Move, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { curly, listTime, WEEKDAYS } from "@/lib/client/format";
import {
  addSubject, classesOf, clear, edit, editMany, flagsAt, MAX, placeOf, put, sameAs, settle, subjectOf, type Details, type Flag, type Key, type WeekDraft,
} from "@/lib/client/import/editor";
import { choicesIn, isChosen, type Choice } from "@/lib/client/import/issues";
import type { Box } from "@/lib/client/import/locate";
import { toMinutes } from "@/lib/timetable/time";
import type { BellSchedule, Subject } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { Field, Input } from "../ui/Field";
import { Crop, Whole, type Shown } from "./PictureView";
import { SubjectDot } from "../app/SubjectTile";
import { SubjectChips } from "./SubjectChips";
import { useYear } from "./use-year";

export type Change = (next: (week: WeekDraft) => WeekDraft, tag?: string) => void;

export const titleOf = (key: Key, schedule: BellSchedule) => {
  const { weekday, slotId } = placeOf(key);
  return `${WEEKDAYS[weekday - 1]}, ${schedule.slots.find((s) => s.id === slotId)?.label ?? slotId}`;
};
export const timeOf = (key: Key, schedule: BellSchedule, clock24: boolean) => {
  const slot = schedule.slots.find((s) => s.id === placeOf(key).slotId);
  return slot ? `${listTime(toMinutes(slot.start), clock24)} to ${listTime(toMinutes(slot.end), clock24)}` : "";
};

/** One doubt: what the reader said, and the answers it was choosing between if it said them. */
const Doubt = ({ flag, settled, week, onChoose }: { flag: Flag; settled: boolean; week: WeekDraft; onChoose: (choice: Choice) => void }) => {
  const cell = week.cells[flag.key];
  const name = subjectOf(week, cell?.subjectId)?.name ?? null;
  const choices = choicesIn(flag);
  return (
    <li className="grid grid-cols-1 gap-2.5">
      <p className="flex gap-2.5 text-pretty">
        <span aria-hidden className={cx("mt-[0.4375rem] size-2 shrink-0 rounded-full transition-colors duration-200", settled ? "bg-ok" : "bg-warn")} />
        <span className={settled ? "text-fg-3" : undefined}>{curly(flag.message)}</span>
      </p>
      {choices.length > 0 && (
        <div role="group" aria-label="Which is it?" className="flex flex-wrap gap-2 pl-4.5">
          {choices.map((choice) => {
            const chosen = isChosen(choice, cell, name);
            return (
              <button key={choice.value ?? ""} type="button" aria-pressed={settled && chosen} onClick={() => onChoose(choice)} className={cx("answer press", settled && chosen && "answer--on")}>
                {settled && chosen && <Check size={14} aria-hidden />}
                {choice.value ?? "Nothing"}
              </button>
            );
          })}
        </div>
      )}
    </li>
  );
};

type Props = {
  week: WeekDraft;
  slotKey: Key;
  change: Change;
  /** Subjects they already have, so a new one keeps its colour. */
  known: Subject[];
  picture: Shown | null;
  box: Box | null;
  /** How many slots are still to check, this one included. */
  left: number;
  typed: string;
  /** Came here from the last doubt, so the keyboard should be ready to answer this one. */
  stepping: boolean;
  onOpenPicture: () => void;
  onNext: () => void;
  onDone: () => void;
  /** An empty slot has just been filled. */
  onFilled: () => void;
  onMove: () => void;
};

/** Everything about one slot: what it looked like, what's in doubt, and what it says. Give it a `key` for each slot. */
export const ClassPanel = ({ week, slotKey, change, known, picture, box, left, typed, stepping, onOpenPicture, onNext, onDone, onFilled, onMove }: Props) => {
  const id = useId();
  const year = useYear();
  const answer = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (stepping) answer.current?.focus({ preventScroll: true }); }, [stepping]);
  // The doubts there were when this was opened. They stay in place as they're settled, so nothing jumps under a finger.
  const [doubts] = useState(() => flagsAt(week, slotKey));
  const [was, setWas] = useState<Details | null>(null);
  /** It has a subject already, so the rest of them stay out of the way until they're wanted. */
  const [choosing, setChoosing] = useState(Boolean(typed) || !week.cells[slotKey]);
  const cell = week.cells[slotKey];
  const subject = subjectOf(week, cell?.subjectId);
  const now = flagsAt(week, slotKey);
  const open = now.length > 0;
  const people = { teacher: new Set<string>(), room: new Set<string>() };
  if (subject) {
    for (const key of classesOf(week, subject.id)) {
      for (const field of ["teacher", "room"] as const) {
        const value = week.cells[key][field];
        if (value) people[field].add(value);
      }
    }
  }

  const remember = () => setWas((before) => before ?? (cell ? { teacher: cell.teacher, room: cell.room } : null));
  const chooseSubject = (name: string) => {
    const filling = !cell;
    change((w) => {
      const added = addSubject(w, name, known, year);
      return added && w.cells[slotKey]?.subjectId !== added.id ? put(added.week, slotKey, added.id) : settle(w, slotKey);
    });
    setChoosing(false);
    if (filling) onFilled();
  };
  const choose = (choice: Choice) => {
    const { field, value } = choice;
    if (field === "subject") {
      return change((w) => {
        const added = value ? addSubject(w, value, known, year) : null;
        if (!added) return w;
        // Only the subject is answered. Doubts about the teacher or room are still there.
        const flags = w.flags.filter((f) => f.key !== slotKey || f.field !== "subject");
        const next = w.cells[slotKey]?.subjectId === added.id ? w : put(added.week, slotKey, added.id);
        return { ...next, flags };
      });
    }
    remember();
    change((w) => edit(w, slotKey, { [field]: value }));
  };
  const type = (field: keyof Details, value: string) => {
    remember();
    change((w) => edit(w, slotKey, { [field]: value || null }), `${slotKey}-${field}`);
  };

  return (
    <div className="grid grid-cols-1 gap-5">
      {picture && (box || doubts.length > 0) && (
        <button type="button" onClick={onOpenPicture} aria-label={box ? "See it in your picture" : "Open your picture"} className="crop-button">
          {box ? <Crop picture={picture} box={box} shape={2.5} /> : <Whole picture={picture} />}
          <span aria-hidden className="crop-button__hint"><Maximize2 size={14} /></span>
        </button>
      )}
      {doubts.length > 0 && (
        <>
          <ul className="grid grid-cols-1 gap-4" aria-label="To check">
            {doubts.map((flag) => <Doubt key={flag.field} flag={flag} settled={!now.some((f) => f.field === flag.field)} week={week} onChoose={choose} />)}
          </ul>
          <div className="flex flex-wrap gap-2">
            {open
              ? <Button ref={answer} variant="primary" onClick={() => { change((w) => settle(w, slotKey)); onNext(); }}>{cell ? "That’s right" : "Leave it empty"}</Button>
              : <Button ref={answer} variant="primary" onClick={onNext}>{left ? `Next, ${left} to check` : "All checked"}</Button>}
            {open && left > 1 && <Button variant="ghost" onClick={onNext}>Skip</Button>}
          </div>
        </>
      )}
      <div className={cx("grid grid-cols-1 gap-5", doubts.length > 0 && "border-t border-line pt-5")}>
        {choosing || !subject ? (
          <SubjectChips subjects={week.subjects} value={subject?.id ?? null} onChoose={chooseSubject} typed={typed} focus={Boolean(subject) || Boolean(typed)} />
        ) : (
          <div className="grid grid-cols-1 gap-1.5">
            <span id={`${id}-subject`} className="text-small font-medium">Subject</span>
            <button type="button" data-subject={subject.colour} onClick={() => setChoosing(true)} aria-describedby={`${id}-subject`} className="picked press">
              <SubjectDot colour={subject.colour} className="size-2.5" />
              <span className="min-w-0 flex-1 truncate">{subject.name}</span>
              <ChevronDown size={16} aria-hidden className="shrink-0 text-fg-3" />
            </button>
          </div>
        )}
        {cell && (
          <form className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3" onSubmit={(event) => { event.preventDefault(); if (!doubts.length) return onDone(); if (open) change((w) => settle(w, slotKey)); onNext(); }}>
            <button type="submit" hidden />
            <Field label="Teacher">
              <Input value={cell.teacher ?? ""} maxLength={MAX.teacher} onChange={(e) => type("teacher", e.target.value)} list={`${id}-teachers`} autoComplete="off" autoCapitalize="words" spellCheck={false} />
            </Field>
            <Field label="Room">
              <Input value={cell.room ?? ""} maxLength={MAX.room} onChange={(e) => type("room", e.target.value)} list={`${id}-rooms`} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            </Field>
            <datalist id={`${id}-teachers`}>{[...people.teacher].map((name) => <option key={name} value={name} />)}</datalist>
            <datalist id={`${id}-rooms`}>{[...people.room].map((name) => <option key={name} value={name} />)}</datalist>
            {was && subject && (["teacher", "room"] as const).map((field) => {
              const same = sameAs(week, slotKey, field, was[field]);
              if (!same.length) return null;
              return (
                <Button key={field} size="sm" className="col-span-2 max-w-full justify-self-start" onClick={() => change((w) => editMany(w, sameAs(w, slotKey, field, was[field]), { [field]: w.cells[slotKey][field] }))}>
                  <span className="truncate">Change the {field} in {same.length === 1 ? "the other one" : `the other ${same.length}`} too</span>
                </Button>
              );
            })}
          </form>
        )}
      </div>
      {cell && (
        <div className="-mx-2 flex flex-wrap items-center gap-1">
          <Button variant="ghost" size="sm" icon={<Move size={15} />} onClick={onMove}>Move</Button>
          <Button variant="ghost" size="sm" icon={<Trash2 size={15} />} onClick={() => { change((w) => clear(w, slotKey)); onDone(); }}>Remove</Button>
        </div>
      )}
    </div>
  );
};
