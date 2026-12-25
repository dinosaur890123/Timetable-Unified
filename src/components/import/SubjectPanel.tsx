"use client";

import { Paintbrush, Trash2 } from "lucide-react";
import { useState } from "react";
import { plural } from "@/lib/client/format";
import { classesOf, detailsFor, editSubjectDetails, isBlank, MAX, recolour, removeSubject, rename, type WeekDraft } from "@/lib/client/import/editor";
import type { Subject } from "@/lib/timetable/types";
import { ColourPicker } from "../app/Pickers";
import { Button } from "../ui/Button";
import { Field, Input } from "../ui/Field";
import type { Change } from "./ClassPanel";

type Props = {
  week: WeekDraft;
  subject: Subject;
  change: Change;
  /** The subjects in their timetable already, whose ids have to stay as they are. */
  saved: Subject[];
  /** It's in hand, so pressing a slot puts it there. */
  placing: boolean;
  onRenamed: (id: string) => void;
  onPlace: () => void;
  onRemoved: () => void;
  /** Just made, so its teacher is the next thing to type. */
  fresh?: boolean;
};

/** A subject's name, colour, and usual teacher and room. What's changed here changes in all of its classes. */
export const SubjectPanel = ({ week, subject, change, saved, placing, onRenamed, onPlace, onRemoved, fresh }: Props) => {
  const [name, setName] = useState(subject.name);
  const classes = classesOf(week, subject.id).length;
  const details = detailsFor(week, subject.id);
  const save = () => {
    if (isBlank(name)) return setName(subject.name);
    const renamed = rename(week, subject.id, name, saved);
    if (renamed.week === week) return;
    change(() => renamed.week);
    onRenamed(renamed.id);
  };
  const type = (field: "teacher" | "room", value: string) => change((w) => editSubjectDetails(w, subject.id, { [field]: value || null }), `${subject.id}-${field}`);
  return (
    <div className="grid grid-cols-1 gap-5">
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Name" error={isBlank(name) ? "It needs a name." : null}>
          <Input value={name} maxLength={MAX.name} onChange={(e) => setName(e.target.value)} onBlur={save} autoComplete="off" autoCapitalize="words" enterKeyHint="done" />
        </Field>
      </form>
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
        <Field label="Teacher"><Input value={details.teacher ?? ""} maxLength={MAX.teacher} onChange={(e) => type("teacher", e.target.value)} autoComplete="off" autoCapitalize="words" spellCheck={false} autoFocus={fresh} /></Field>
        <Field label="Room"><Input value={details.room ?? ""} maxLength={MAX.room} onChange={(e) => type("room", e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} /></Field>
      </div>
      <div className="grid grid-cols-1 gap-1.5">
        <span className="text-small font-medium">Colour</span>
        <ColourPicker value={subject.colour} onChange={(colour) => change((w) => recolour(w, subject.id, colour))} className="-ml-1.5" />
      </div>
      <div className="-mx-2 flex flex-wrap items-center gap-1">
        {!placing && <Button variant="ghost" size="sm" icon={<Paintbrush size={15} />} onClick={onPlace}>Put it in more periods</Button>}
        <Button variant="ghost" size="sm" icon={<Trash2 size={15} />} onClick={() => { change((w) => removeSubject(w, subject.id)); onRemoved(); }}>
          {classes ? `Remove it and its ${plural(classes, "class", "classes")}` : "Remove"}
        </Button>
      </div>
    </div>
  );
};
