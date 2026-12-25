"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { idFor, nameFor } from "@/lib/client/admin/bells";
import { editSchool } from "@/lib/client/admin/draft";
import { YEARS } from "@/lib/client/admin/school";
import { saySchedule, sayYears } from "@/lib/timetable/changes";
import { supportedYears } from "@/lib/timetable/engine";
import type { BellSchedule, SchoolData } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { Choice } from "../ui/Choices";
import { Field, Select } from "../ui/Field";
import { Dialog } from "../ui/Modal";
import { FormFooter } from "./FormFooter";

type How = "same" | "copy" | "empty";

const YearForm = ({ school, from, onClose }: { school: SchoolData; from: string | null; onClose: () => void }) => {
  const router = useRouter();
  const closed = YEARS.filter((y) => !supportedYears(school).includes(y));
  const usual = school.schedules.filter((s) => s.yearGroups.length);
  const [year, setYear] = useState(() => closed.find((y) => y > 9) ?? closed[0]);
  const [source, setSource] = useState(from ?? usual[0]?.id ?? "");
  const [how, setHow] = useState<How>(usual.length ? "copy" : "empty");
  const model = school.schedules.find((s) => s.id === source);
  const theirs = model ? (model.yearGroups.length ? `${sayYears(model.yearGroups)}’s` : `“${model.name}”`) : "";

  const go = () => {
    if (how === "same" && model) {
      editSchool((s) => ({ ...s, schedules: s.schedules.map((b) => (b.id === model.id ? { ...b, yearGroups: [...b.yearGroups, year].sort((a, b) => a - b) } : b)) }));
      onClose();
      return;
    }
    const name = nameFor(`Year ${year}`, school.schedules.map((s) => s.name));
    const made: BellSchedule = {
      id: idFor(`year-${year}`, school.schedules.map((s) => s.id)), name, yearGroups: [year],
      slots: how === "copy" && model ? structuredClone(model.slots) : [{ id: "1", label: "Period 1", kind: "class", start: "08:55", end: "09:55" }],
    };
    editSchool((s) => ({ ...s, schedules: [...s.schedules, made].sort((a, b) => (a.yearGroups[0] ?? 99) - (b.yearGroups[0] ?? 99)) }));
    onClose();
    router.push(`/admin/bells/${made.id}`);
  };

  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <Field label="Which year"><Select value={year} onChange={(e) => setYear(Number(e.target.value))}>{closed.map((y) => <option key={y} value={y}>Year {y}</option>)}</Select></Field>
      {usual.length > 1 && how !== "empty" && (
        <Field label="Whose bells to start from"><Select value={source} onChange={(e) => setSource(e.target.value)}>{usual.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      )}
      <Choice
        label="Their bells" value={how} onChange={setHow}
        options={[
          ...(model ? [
            { value: "copy" as const, label: `Start from ${theirs}, then change the times`, hint: saySchedule(model) },
            { value: "same" as const, label: `Exactly the same as ${theirs}`, hint: "One set of bells for both, so changing one changes the other" },
          ] : []),
          { value: "empty", label: "Start from nothing", hint: "And add each period yourself" },
        ]}
      />
      <p className="text-small text-pretty text-fg-3">Nobody in Year {year} can sign up until you save. As soon as you do, they can, so check the times first.</p>
      <FormFooter>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary">{how === "same" ? `Add Year ${year}` : "Set the times"}</Button>
      </FormFooter>
    </form>
  );
};

/** A year group can use Synchron once it has bells, so adding them is how it's opened. */
export const OpenYearDialog = ({ open, school, from = null, onClose }: { open: boolean; school: SchoolData; from?: string | null; onClose: () => void }) => (
  <Dialog open={open} onClose={onClose} width="29rem" title="Open another year" description="A year can use Synchron once it has bells.">
    <YearForm key={String(open)} school={school} from={from} onClose={onClose} />
  </Dialog>
);
