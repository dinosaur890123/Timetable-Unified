"use client";

import { Palette, Plus } from "lucide-react";
import { useId, useState } from "react";
import { classesOf, detailsFor, editSubjectDetails, MAX, type WeekDraft } from "@/lib/client/import/editor";
import { electivesEach, inSchoolOrder, offersFor } from "@/lib/client/import/subjects";
import type { Subject } from "@/lib/timetable/types";
import { SubjectDot } from "../app/SubjectTile";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { Field, Input } from "../ui/Field";
import { Sheet } from "../ui/Modal";
import type { Change } from "./ClassPanel";
import { focusSlot } from "./EditGrid";
import { SubjectChips } from "./SubjectChips";
import { useYear } from "./use-year";

type Props = {
  week: WeekDraft;
  /** The one in hand. */
  brush: string | null;
  onAdd: (name: string) => void;
  onChoose: (id: string) => void;
};

/** What they haven't added yet. The electives go once they have as many as most people do. */
const unused = (week: WeekDraft, year: number) => {
  const { everyone, electives } = offersFor(year);
  const has = (name: string) => week.subjects.some((s) => s.name.toLowerCase() === name.toLowerCase());
  return { everyone: everyone.filter((name) => !has(name)), electives: electives.filter(has).length >= electivesEach(year) ? [] : electives.filter((name) => !has(name)) };
};

const Offers = ({ title, names, onAdd }: { title?: string; names: string[]; onAdd: (name: string) => void }) => {
  const id = useId();
  if (!names.length) return null;
  return (
    <div role="group" aria-labelledby={title && id} aria-label={title ? undefined : "Subjects to add"} className="mt-5 first:mt-3">
      {title && <h3 id={id} className="mb-2 text-small text-fg-3">{title}</h3>}
      <div className="chips">
        {names.map((name) => <button key={name} type="button" onClick={() => onAdd(name)} className="chip chip--new"><Plus size={13} aria-hidden className="shrink-0" />{name}</button>)}
      </div>
    </div>
  );
};

const Row = ({ week, subject, on, detail, onChoose }: { week: WeekDraft; subject: Subject; on?: boolean; detail?: string; onChoose: (id: string) => void }) => (
  <button type="button" data-subject={subject.colour} aria-pressed={on} onClick={() => onChoose(subject.id)} className={cx("subject", on && "subject--on")}>
    <SubjectDot colour={subject.colour} className="size-2.5" />
    <span className="min-w-0 flex-1 truncate font-medium">{subject.name}</span>
    {detail && <span className="max-w-[45%] truncate text-small text-fg-3">{detail}</span>}
    <span className="w-5 shrink-0 text-right text-small text-fg-3 tabular-nums"><span className="sr-only">, classes: </span>{classesOf(week, subject.id).length}</span>
  </button>
);

/** Every subject in the week, to change one everywhere at once. */
export const SubjectList = ({ week, onChoose, bare }: Pick<Props, "week" | "onChoose"> & { bare?: boolean }) => {
  const id = useId();
  const year = useYear();
  if (!week.subjects.length) return null;
  return (
    <section aria-labelledby={bare ? undefined : id}>
      {!bare && (
        <div className="mb-3">
          <h2 id={id} className="text-lead font-semibold">Subjects</h2>
          <p className="mt-0.5 text-small text-pretty text-fg-2">Choose one to change its name or colour everywhere.</p>
        </div>
      )}
      <ul className="-mx-3">{inSchoolOrder(week.subjects, year).map((s) => <li key={s.id}><Row week={week} subject={s} onChoose={onChoose} /></li>)}</ul>
    </section>
  );
};

/** Filling a week in: add a subject, press the periods it's in, and go on to the next. The one in hand opens up for its teacher and room. */
export const SubjectBench = ({ week, brush, fresh, change, onAdd, onChoose, onOpen }: Props & { fresh: boolean; change: Change; onOpen: (id: string) => void }) => {
  const id = useId();
  const type = (subject: string, field: "teacher" | "room", value: string) => change((w) => editSubjectDetails(w, subject, { [field]: value || null }), `${subject}-${field}`);
  const year = useYear();
  const { everyone, electives } = unused(week, year);
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-lead font-semibold">Subjects</h2>
      <p className="mt-0.5 mb-3.5 text-small text-pretty text-fg-2">Choose one, then press the periods it’s in. Press again to take it out.</p>
      <SubjectChips key={week.subjects.length} label="Add a subject" hideLabel placeholder="Add a subject" quiet focus={!week.subjects.length} subjects={[]} hidden={week.subjects} value={null} onChoose={onAdd} />
      {week.subjects.length > 0 && (
        <ul className="-mx-3 mt-3">
          {inSchoolOrder(week.subjects, year).map((s) => {
            const { teacher, room } = detailsFor(week, s.id);
            const on = brush === s.id;
            return (
              <li key={s.id}>
                <Row week={week} subject={s} on={on} detail={on ? undefined : [teacher, room].filter(Boolean).join(", ")} onChoose={onChoose} />
                {on && (
                  <form className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2.5 px-3 pt-3 pb-4" onSubmit={(event) => { event.preventDefault(); focusSlot(null, null); }}>
                    <button type="submit" hidden />
                    <Field label="Teacher"><Input value={teacher ?? ""} maxLength={MAX.teacher} onChange={(e) => type(s.id, "teacher", e.target.value)} autoComplete="off" autoCapitalize="words" spellCheck={false} autoFocus={fresh} /></Field>
                    <Field label="Room"><Input value={room ?? ""} maxLength={MAX.room} onChange={(e) => type(s.id, "room", e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} /></Field>
                    <Button size="sm" variant="ghost" icon={<Palette size={15} />} className="col-span-2 -ml-2 justify-self-start" onClick={() => onOpen(s.id)}>Name and colour</Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Offers title={`Everyone in Year ${year}`} names={everyone} onAdd={onAdd} />
      <Offers title="Electives" names={electives} onAdd={onAdd} />
    </section>
  );
};

/** On a phone: subjects along the bottom, under a thumb. */
export const SubjectTray = ({ week, brush, onAdd, onChoose }: Props) => {
  const [adding, setAdding] = useState(false);
  const year = useYear();
  const { everyone, electives } = unused(week, year);
  const add = (name: string) => { setAdding(false); onAdd(name); };
  return (
    <>
      <div role="group" aria-label="Subjects" className="tray">
        <button type="button" onClick={() => setAdding(true)} className="chip chip--new"><Plus size={13} aria-hidden className="shrink-0" />Subject</button>
        {inSchoolOrder(week.subjects, year).map((s) => (
          <button key={s.id} type="button" data-subject={s.colour} aria-pressed={brush === s.id} onClick={() => onChoose(s.id)} className={cx("chip", brush === s.id && "chip--on")}>
            <span className="truncate">{s.name}</span>
          </button>
        ))}
        {everyone.map((name) => <button key={name} type="button" onClick={() => onAdd(name)} aria-label={`Add ${name}`} className="chip chip--new"><Plus size={13} aria-hidden className="shrink-0" />{name}</button>)}
      </div>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a subject">
        <SubjectChips label="Subject" hideLabel quiet subjects={[]} hidden={week.subjects} value={null} onChoose={add} />
        <Offers title={`Everyone in Year ${year}`} names={everyone} onAdd={add} />
        <Offers title="Electives" names={electives} onAdd={add} />
      </Sheet>
    </>
  );
};
