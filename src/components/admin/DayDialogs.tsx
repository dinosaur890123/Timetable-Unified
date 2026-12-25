"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { clockOf, finishEarly, idFor, lastBell, nameFor, sameSlots, type Early } from "@/lib/client/admin/bells";
import { editSchool } from "@/lib/client/admin/draft";
import { dayDoubt, nextDayBack, onDay, usualBells, weekdaysBetween } from "@/lib/client/admin/school";
import { useClock24 } from "@/lib/client/app";
import { useToday } from "@/lib/client/clock";
import { longDate, sayTime } from "@/lib/client/format";
import { saySchedule, sayTimes, sayYears, type DayRange } from "@/lib/timetable/changes";
import { supportedYears } from "@/lib/timetable/engine";
import { daysBetween, toMinutes, weekdayOf } from "@/lib/timetable/time";
import type { BellSchedule, CalendarDay, SchoolData } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { Checkbox, Choice, Segmented } from "../ui/Choices";
import { Field, Input, Select } from "../ui/Field";
import { Dialog, useLast } from "../ui/Modal";
import { Notice } from "../ui/Page";
import { DayStrip, spanOf } from "./DayStrip";
import { FormFooter } from "./FormFooter";
import { reviewChanges } from "./SaveBar";

const isDate = (text: string) => /^\d{4}-\d\d-\d\d$/.test(text);

/** Everyone, or some of the years. Only asked when there's more than one to choose from. */
const Who = ({ open, years, onChange }: { open: number[]; years: number[]; onChange: (years: number[]) => void }) => {
  if (open.length < 2 && !years.length) return null;
  const all = [...new Set([...open, ...years])].sort((a, b) => a - b);
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-small font-medium">Who it’s for</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <label className="flex min-h-9 items-center gap-2.5"><Checkbox checked={!years.length} onChange={(on) => onChange(on ? [] : open.slice(0, 1))} />Everyone</label>
        {all.map((y) => (
          <label key={y} className="flex min-h-9 items-center gap-2.5"><Checkbox checked={years.includes(y)} onChange={(on) => onChange(on ? [...years, y] : years.filter((x) => x !== y))} />Year {y}</label>
        ))}
      </div>
    </fieldset>
  );
};

// ---- Early finish -------------------------------------------------------------------------------------------------------------

const EarlyForm = ({ school, onClose }: { school: SchoolData; onClose: () => void }) => {
  const today = useToday();
  const clock24 = useClock24();
  const open = supportedYears(school);
  const [date, setDate] = useState(() => nextDayBack(school, today) ?? today);
  const [years, setYears] = useState<number[]>([]);
  const usual = usualBells(school, years);
  const [time, setTime] = useState(() => clockOf(toMinutes(lastBell(usual[0]) ?? "15:20") - 60));
  const [how, setHow] = useState<Early>("squeeze");
  const [label, setLabel] = useState("Early finish");
  const days = usual.map((schedule) => ({ schedule, slots: time ? finishEarly(schedule.slots, time, how) : null }));
  const first = days[0];
  const end = first && lastBell(first.schedule);
  const late = Boolean(time && end && time >= end);
  const impossible = !late && days.some((d) => !d.slots);
  const doubt = isDate(date) ? dayDoubt({ date, type: "bells", label, yearGroups: years }, school) : null;
  const ready = isDate(date) && time && label.trim() && !late && !impossible;

  const add = () => {
    if (!ready) return;
    editSchool((s) => {
      const schedules = [...s.schedules];
      const added = days.map(({ schedule, slots }): CalendarDay => {
        // The same early finish as last time runs to the same bells, rather than another copy of them.
        let bells = schedules.find((b) => !b.yearGroups.length && sameSlots(b.slots, slots!));
        if (!bells) {
          const name = nameFor(`${label.trim().slice(0, 30)}, ${sayTime(toMinutes(time), false)}${days.length > 1 ? `, ${sayYears(schedule.yearGroups)}` : ""}`, schedules.map((b) => b.name));
          bells = { id: idFor(name, schedules.map((b) => b.id)), name, yearGroups: [], slots: slots! };
          schedules.push(bells);
        }
        const only = days.length > 1 ? schedule.yearGroups.filter((y) => !years.length || years.includes(y)) : years;
        return { date, type: "bells", label: label.trim(), scheduleId: bells.id, ...(only.length && { yearGroups: only }) };
      });
      return { ...s, schedules, days: [...s.days, ...added].sort((a, b) => a.date.localeCompare(b.date)) };
    });
    onClose();
    reviewChanges();
  };

  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <div className="grid grid-cols-2 gap-3">
        <Field className="content-start" label="Which day" hint={isDate(date) ? longDate(date) : undefined}><Input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field className="content-start" label="Last bell" hint={end ? `Usually ${sayTime(toMinutes(end), clock24)}` : undefined} error={late ? "That isn’t early." : null}><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
      </div>
      <Choice
        label="What happens to the day" value={how} onChange={setHow}
        options={[
          { value: "squeeze", label: "Every period is shorter", hint: "All of them still happen, and breaks stay the same length" },
          { value: "cut", label: "It just stops early", hint: "The usual bells until then, and later periods don’t happen" },
        ]}
      />
      <Who open={open} years={years} onChange={setYears} />
      <Field label="What students see" hint="Shown beside the day"><Input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} /></Field>
      {doubt && <Notice tone="warn">{doubt}</Notice>}
      {impossible && <Notice tone="warn">{how === "squeeze" ? "There isn’t time for every period if it ends then. Let it stop early instead, or choose a later time." : "That’s before the first period, so it would be a day off."}</Notice>}
      {!late && !impossible && days.map(({ schedule, slots }) => slots && (
        <div key={schedule.id} className="grid gap-2">
          <p className="text-small text-fg-3">{days.length > 1 ? `${sayYears(schedule.yearGroups)}: the usual day, then this one` : "The usual day, then this one"}</p>
          <DayStrip slots={schedule.slots} span={spanOf(schedule.slots)} thin className="opacity-60" />
          <DayStrip slots={slots} span={spanOf(schedule.slots)} thin hours clock24={clock24} />
          <dl className="grid gap-x-8 text-small tabular-nums sm:grid-cols-2">
            {slots.filter((s) => s.kind === "class" && !s.optional).map((s) => <div key={s.id} className="flex justify-between gap-4 py-0.5"><dt className="text-fg-2">{s.label}</dt><dd>{sayTimes(s.start, s.end)}</dd></div>)}
          </dl>
        </div>
      ))}
      <FormFooter><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={!ready}>Continue</Button></FormFooter>
    </form>
  );
};

/** "School finishes early tomorrow", in as few steps as it can be done safely. */
export const EarlyDialog = ({ open, school, onClose }: { open: boolean; school: SchoolData; onClose: () => void }) => {
  const today = useToday();
  const next = nextDayBack(school, today);
  return (
    <Dialog open={open} onClose={onClose} width="31rem" title="School finishes early" description={next ? `Set for ${onDay(next, today).replace(/^on /, "")}, or choose another day.` : undefined}>
      <EarlyForm key={String(open)} school={school} onClose={onClose} />
    </Dialog>
  );
};

// ---- Any other day -------------------------------------------------------------------------------------------------------------

const NEW = "new:";

const DayForm = ({ range, school, onClose }: { range: DayRange | null; school: SchoolData; onClose: () => void }) => {
  const router = useRouter();
  const today = useToday();
  const open = supportedYears(school);
  const old = range?.day ?? null;
  const [from, setFrom] = useState(range?.from ?? nextDayBack(school, today) ?? today);
  const [to, setTo] = useState(range && range.to !== range.from ? range.to : "");
  const [type, setType] = useState<CalendarDay["type"]>(old?.type ?? "off");
  const [label, setLabel] = useState(old?.label ?? "");
  const [years, setYears] = useState<number[]>(old?.yearGroups ?? []);
  const oneOffs = school.schedules.filter((s) => !s.yearGroups.length);
  const usual = school.schedules.filter((s) => s.yearGroups.length);
  const [bells, setBells] = useState(old?.scheduleId ?? oneOffs[0]?.id ?? (usual[0] ? `${NEW}${usual[0].id}` : ""));
  const [asked, setAsked] = useState(false);
  const last = to && to > from ? to : from;
  const dates = isDate(from) ? (last === from ? [from] : weekdaysBetween(from, last)) : [];
  const chosen = school.schedules.find((s) => s.id === bells);
  const rest: SchoolData = { ...school, days: school.days.filter((d) => !range?.days.includes(d)) };
  const doubt = dates.length ? dayDoubt({ date: dates[0], type, label, yearGroups: years }, rest) : null;
  const missing = { from: isDate(from) ? (to && to < from ? "It ends before it starts." : null) : "Choose a day.", label: label.trim() ? null : "Say what it is." };
  const ready = !missing.from && !missing.label && dates.length > 0 && (type !== "bells" || Boolean(bells));

  const save = () => {
    setAsked(true);
    if (!ready) return;
    let made: BellSchedule | null = null;
    if (type === "bells" && bells.startsWith(NEW)) {
      const source = school.schedules.find((s) => s.id === bells.slice(NEW.length));
      const name = nameFor(label.trim().slice(0, 50), school.schedules.map((s) => s.name));
      made = { id: idFor(name, school.schedules.map((s) => s.id)), name, yearGroups: [], slots: structuredClone(source?.slots ?? []) };
    }
    const day = { type, label: label.trim(), ...(type === "bells" && { scheduleId: made?.id ?? bells }), ...(years.length && { yearGroups: [...years].sort((a, b) => a - b) }) };
    editSchool((s) => ({
      ...s,
      schedules: made ? [...s.schedules, made] : s.schedules,
      days: [...s.days.filter((d) => !range?.days.includes(d)), ...dates.map((date) => ({ date, ...day }))].sort((a, b) => a.date.localeCompare(b.date)),
    }));
    onClose();
    if (made) router.push(`/admin/bells/${made.id}`);
  };
  const remove = () => {
    editSchool((s) => ({ ...s, days: s.days.filter((d) => !range?.days.includes(d)) }));
    onClose();
  };

  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Segmented label="What kind of day" value={type} onChange={setType} options={[{ value: "off", label: "No school" }, { value: "bells", label: "Other bells" }, { value: "note", label: "A note" }]} />
      <div className="grid grid-cols-2 gap-3">
        <Field className="content-start" label={to ? "From" : "Which day"} hint={isDate(from) ? longDate(from) : undefined} error={asked || to ? missing.from : null}><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field className="content-start" label="Until (if it’s longer)" hint={to && dates.length ? `${dates.length} school ${dates.length === 1 ? "day" : "days"}` : undefined}><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      <Field label={type === "off" ? "Why" : type === "bells" ? "What’s on" : "The note"} hint="Students see this beside the day" error={asked ? missing.label : null}>
        <Input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder={{ off: "Staff development day", bells: "Swimming carnival", note: "Photo day" }[type]} data-autofocus={range ? undefined : ""} />
      </Field>
      {type === "bells" && (
        <div className="grid gap-3">
          <Field label="Which bells" hint={chosen ? saySchedule(chosen) : "You’ll set the times next. They start as a copy."}>
            <Select value={bells} onChange={(e) => setBells(e.target.value)}>
              {oneOffs.length > 0 && <optgroup label="Made for one-off days">{oneOffs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
              <optgroup label="Make new ones">{usual.map((s) => <option key={s.id} value={`${NEW}${s.id}`}>Start from {sayYears(s.yearGroups)}’s usual day</option>)}</optgroup>
              {(usual.length > 1 || usual.some((s) => s.id === bells)) && <optgroup label="Someone’s usual day">{usual.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
            </Select>
          </Field>
          {chosen && <DayStrip slots={chosen.slots} thin hours />}
        </div>
      )}
      <Who open={open} years={years} onChange={setYears} />
      {doubt && <Notice tone="warn">{doubt}</Notice>}
      {isDate(from) && !to && weekdayOf(from) <= 5 && daysBetween(from, today) > 0 && <Notice tone="warn">That day has already been.</Notice>}
      <FormFooter left={range && <Button variant="danger" onClick={remove}>Remove</Button>}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary">{type === "bells" && bells.startsWith(NEW) ? "Set the times" : range ? "Done" : "Add"}</Button>
      </FormFooter>
    </form>
  );
};

/** One day, or a few in a row, that isn't like the others. */
export const DayDialog = ({ editing, school, onClose }: { editing: { range: DayRange | null } | null; school: SchoolData; onClose: () => void }) => {
  const last = useLast(editing);
  return (
    <Dialog open={editing !== null} onClose={onClose} width="31rem" title={last?.range ? "Change this day" : "Add a one-off day"}>
      {last && <DayForm key={`${last.range?.from}${last.range?.day.label}${editing === null}`} range={last.range} school={school} onClose={onClose} />}
    </Dialog>
  );
};
