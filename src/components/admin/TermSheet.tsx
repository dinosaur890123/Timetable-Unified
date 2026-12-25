"use client";

import { useState } from "react";
import { editSchool } from "@/lib/client/admin/draft";
import { sortTerms, termDoubts, termProblems, weekOneChoices } from "@/lib/client/admin/school";
import { useToday } from "@/lib/client/clock";
import { longDate, shortDate } from "@/lib/client/format";
import { termName } from "@/lib/timetable/changes";
import { weekLetterAt, weekNumberAt } from "@/lib/timetable/engine";
import { addDays, mondayOf } from "@/lib/timetable/time";
import type { SchoolData, Term } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { Segmented } from "../ui/Choices";
import { confirm } from "../ui/Confirm";
import { Field, Input, Select } from "../ui/Field";
import { Sheet, useLast } from "../ui/Modal";
import { Notice } from "../ui/Page";
import { FormFooter } from "./FormFooter";
import { TermCalendar } from "./TermCalendar";

type Editing = { term: Term; fresh: boolean };

const TermForm = ({ editing: { term: given, fresh }, school, onClose }: { editing: Editing; school: SchoolData; onClose: () => void }) => {
  const [term, setTerm] = useState(given);
  const today = useToday();
  const problems = termProblems(term, school.terms);
  const said = (field: string) => problems.find((p) => p.field === field)?.message ?? null;
  const dated = !problems.some((p) => p.field === "start" || p.field === "end");
  const doubts = problems.length ? [] : termDoubts(term);
  const change = (patch: Partial<Term>) => setTerm((now) => ({ ...now, ...patch }));
  /** Moving the first day takes week 1 with it, as long as it's still a sensible place for it. */
  const setStart = (start: string) => {
    const kept = !start || weekOneChoices({ ...term, start }).includes(term.weekOne) && Math.abs(Date.parse(start) - Date.parse(term.weekOne)) < 21 * 86_400_000;
    change({ start, ...(!kept && { weekOne: mondayOf(start) }) });
  };

  const done = () => {
    editSchool((s) => ({ ...s, terms: sortTerms(fresh ? [...s.terms, term] : s.terms.map((t) => (t.id === term.id ? term : t))) }));
    onClose();
  };
  const remove = async () => {
    const yes = await confirm({ title: `Remove ${termName(given)}?`, body: "Students won’t have classes showing on those dates. Nothing happens until you save.", action: "Remove", danger: true });
    if (!yes) return;
    editSchool((s) => ({ ...s, terms: s.terms.filter((t) => t.id !== given.id) }));
    onClose();
  };

  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); if (!problems.length) done(); }}>
      <Field label="Name" error={said("name")}><Input value={term.name} maxLength={24} onChange={(e) => change({ name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field className="content-start" label="First day for students" hint={term.start ? longDate(term.start) : undefined} error={said("start")}><Input type="date" value={term.start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field className="content-start" label="Last day" hint={term.end ? longDate(term.end) : undefined} error={said("end")}><Input type="date" value={term.end} min={term.start} onChange={(e) => change({ end: e.target.value })} /></Field>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <Field label="Week 1 is the week of" error={said("weekOne")}>
          <Select value={term.weekOne} onChange={(e) => change({ weekOne: e.target.value })}>
            {weekOneChoices(term).map((monday) => <option key={monday} value={monday}>{`Mon ${shortDate(monday)}${term.start && monday === mondayOf(term.start) ? ", first back" : term.start && addDays(monday, 7) === mondayOf(term.start) ? ", week before" : ""}`}</option>)}
          </Select>
        </Field>
        <Segmented label="Week 1 is" value={term.weekOneLetter} onChange={(weekOneLetter) => change({ weekOneLetter, letterChecked: true })} className="w-24" options={[{ value: "A", label: "A", name: "An A week" }, { value: "B", label: "B", name: "A B week" }]} />
      </div>
      {doubts.map((doubt) => <Notice key={doubt} tone="warn">{doubt}</Notice>)}
      {dated && (
        <div>
          <p className="mb-2 text-small text-pretty text-fg-2">
            So students come back on {longDate(term.start)}, in week {Math.max(0, weekNumberAt(term, term.start))}{weekLetterAt(term, term.start)}. Shaded weeks are B weeks.
          </p>
          <TermCalendar term={term} days={school.days} today={today} />
        </div>
      )}
      <FormFooter left={!fresh && <Button variant="danger" onClick={() => void remove()}>Remove</Button>}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={problems.length > 0}>{fresh ? "Add term" : "Done"}</Button>
      </FormFooter>
    </form>
  );
};

/** A term's dates, with what they do to every week in it drawn underneath. */
export const TermSheet = ({ editing, school, onClose }: { editing: Editing | null; school: SchoolData; onClose: () => void }) => {
  const last = useLast(editing);
  if (!last) return null;
  return (
    <Sheet open={editing !== null} onClose={onClose} title={last.fresh ? "Add a term" : termName(last.term)} description={last.fresh ? "These dates are only a guess, so check them against the school’s calendar." : undefined}>
      <TermForm key={`${last.term.id}${editing === null}`} editing={last} school={school} onClose={onClose} />
    </Sheet>
  );
};
