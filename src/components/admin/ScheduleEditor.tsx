"use client";

import { ArrowDown, ArrowLeft, ArrowUp, Copy, Ellipsis, Eye, ListPlus, Plus, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SchoolUsage } from "@/lib/api/contract";
import { useClock24 } from "@/lib/client/app";
import { addAfter, pushFrom, slotDoubts, slotProblems, sortSlots, swapWithNext, type SlotProblem } from "@/lib/client/admin/bells";
import { editSchool, school as resource, useSchoolDraft } from "@/lib/client/admin/draft";
import { daysUsing, lostSlots, YEARS } from "@/lib/client/admin/school";
import { useToday } from "@/lib/client/clock";
import { mediumDate, plural } from "@/lib/client/format";
import { joinDays, saySchedule, sayYears } from "@/lib/timetable/changes";
import { toMinutes } from "@/lib/timetable/time";
import type { BellSchedule, BellSlot, SchoolData, SlotKind } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/Choices";
import { confirm } from "../ui/Confirm";
import { cx } from "../ui/cx";
import { Field, Input, Select } from "../ui/Field";
import { IconButton } from "../ui/IconButton";
import { EmptyState, Notice, PageHeader } from "../ui/Page";
import { Menu } from "../ui/Popover";
import { toast } from "../ui/Toast";
import { BellsSkeleton } from "./BellsScreen";
import { DayStrip } from "./DayStrip";
import { Loaded } from "./Loaded";
import { OpenYearDialog } from "./OpenYearDialog";

const KINDS: { value: SlotKind; label: string }[] = [{ value: "class", label: "Period" }, { value: "break", label: "Break" }, { value: "home", label: "Roll call" }];

const lengthOf = (slot: BellSlot) => (slot.start && slot.end && slot.end > slot.start ? `${toMinutes(slot.end) - toMinutes(slot.start)} min` : "");

type RowProps = {
  slot: BellSlot; index: number; last: boolean; problems: SlotProblem[]; doubts: string[];
  onChange: (patch: Partial<BellSlot>) => void; onFix: (problem: SlotProblem) => void; onAdd: () => void; onMove: (by: 1 | -1) => void; onRemove: () => void; onFocus: () => void;
};

const SlotRow = ({ slot, index, last, problems, doubts, onChange, onFix, onAdd, onMove, onRemove, onFocus }: RowProps) => {
  const name = slot.label.trim() || `Row ${index + 1}`;
  const wrong = (field: SlotProblem["field"]) => problems.some((p) => p.field === field) || undefined;
  const about = problems.length ? `slot-${index}-problem` : undefined;
  return (
    <li className="slots__item" onFocusCapture={onFocus} aria-label={name}>
      <div className="slots__row">
        <Input aria-label={`Code for ${name}`} aria-invalid={wrong("id")} aria-describedby={about} value={slot.id} maxLength={8} autoCapitalize="off" autoComplete="off" spellCheck={false} onChange={(e) => onChange({ id: e.target.value.trim() })} className="px-2.5 text-center" />
        <Input aria-label={`Name of row ${index + 1}`} aria-invalid={wrong("label")} aria-describedby={about} value={slot.label} maxLength={24} placeholder="Name" autoComplete="off" onChange={(e) => onChange({ label: e.target.value })} data-slot-name={index} />
        <div className="slots__when">
          <Input type="time" aria-label={`${name} starts`} aria-invalid={wrong("start")} aria-describedby={about} value={slot.start} onChange={(e) => onChange({ start: e.target.value })} className="px-2.5 tabular-nums" />
          <Input type="time" aria-label={`${name} ends`} aria-invalid={wrong("end")} aria-describedby={about} value={slot.end} onChange={(e) => onChange({ end: e.target.value })} className="px-2.5 tabular-nums" />
          <Select aria-label={`What ${name} is`} value={slot.kind} onChange={(e) => onChange({ kind: e.target.value as SlotKind })}>{KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select>
        </div>
        <span className="slots__length text-small text-fg-3 tabular-nums"><span className="slots__brief">{lengthOf(slot)}{slot.optional && <><br />Optional</>}</span>{slot.optional && <span className="slots__full">Only for people with a class in it</span>}</span>
        <Menu
          label={`${name}: more`} placement="bottom-end"
          trigger={(props) => <IconButton {...props} label={`More for ${name}`} className="slots__menu"><Ellipsis size={18} /></IconButton>}
          items={[
            { label: "Add one after this", icon: <ListPlus size={16} />, onSelect: onAdd },
            { label: "Move earlier", icon: <ArrowUp size={16} />, disabled: index === 0, onSelect: () => onMove(-1) },
            { label: "Move later", icon: <ArrowDown size={16} />, disabled: last, onSelect: () => onMove(1) },
            { label: slot.optional ? "Show for everyone" : "Only show if they have a class", icon: <Eye size={16} />, onSelect: () => onChange({ optional: slot.optional ? undefined : true }) },
            { label: "Remove", icon: <Trash2 size={16} />, danger: true, apart: true, onSelect: onRemove },
          ]}
        />
      </div>
      {problems.length > 0 && (
        <div id={about} role="alert" className="grid gap-2 pb-3">
          {problems.map((p) => (
            <div key={p.message} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-small">
              <p className="text-danger">{p.message}</p>
              {p.sort && <Button size="sm" onClick={() => onFix(p)}>Put them in order</Button>}
              {p.push && <Button size="sm" onClick={() => onFix(p)}>Move it and the rest {p.push} min later</Button>}
            </div>
          ))}
        </div>
      )}
      {!problems.length && doubts.map((d) => <p key={d} className="pb-3 text-small text-warn">{d}</p>)}
    </li>
  );
};

/** Which years these are the usual bells for. A year can only have one lot, so the others say where theirs are. */
const Years = ({ schedule, school, onChange }: { schedule: BellSchedule; school: SchoolData; onChange: (years: number[]) => void }) => {
  const elsewhere = (year: number) => school.schedules.find((s) => s.id !== schedule.id && s.yearGroups.includes(year));
  return (
    <fieldset>
      <legend className="mb-1 text-small font-medium">Whose usual day this is</legend>
      <div className="flex flex-wrap gap-x-5">
        {YEARS.map((year) => {
          const has = elsewhere(year);
          return (
            <label key={year} className={cx("flex min-h-10 items-center gap-2.5", has && "text-fg-3")}>
              <Checkbox disabled={Boolean(has)} checked={schedule.yearGroups.includes(year)} onChange={(on) => onChange(on ? [...schedule.yearGroups, year].sort((a, b) => a - b) : schedule.yearGroups.filter((y) => y !== year))} />
              Year {year}{has && <span className="sr-only"> has its own bells</span>}
            </label>
          );
        })}
      </div>
      <p className="text-small text-pretty text-fg-3">
        {schedule.yearGroups.length ? "Taking a year off closes it. Greyed-out years have their own bells." : "None, so these are only used on one-off days."}
      </p>
    </fieldset>
  );
};

const Editor = ({ schedule, school, saved, usage }: { schedule: BellSchedule; school: SchoolData; saved: SchoolData; usage: SchoolUsage }) => {
  const router = useRouter();
  const clock24 = useClock24();
  const today = useToday();
  const [on, setOn] = useState<number | null>(null);
  const [copying, setCopying] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  /** Where the keyboard should be once the rows have changed: a new row’s name, or the menu of one that’s moved. */
  const wanted = useRef<string | null>(null);
  const { slots } = schedule;
  const old = saved.schedules.find((s) => s.id === schedule.id);
  const changed = old ? JSON.stringify(old) !== JSON.stringify(schedule) : true;
  const problems = useMemo(() => slotProblems(slots), [slots]);
  const doubts = useMemo(() => slotDoubts(slots), [slots]);
  const lost = lostSlots(old, schedule, usage);
  const uses = joinDays(daysUsing(school, schedule.id)).filter((r) => r.to >= today);
  const students = usage.years.filter((y) => schedule.yearGroups.includes(y.yearGroup)).reduce((n, y) => n + y.students, 0);

  const edit = (patch: Partial<BellSchedule>) => editSchool((s) => ({ ...s, schedules: s.schedules.map((b) => (b.id === schedule.id ? { ...b, ...patch } : b)) }));
  const setSlots = (next: BellSlot[]) => edit({ slots: next });
  const change = (i: number, patch: Partial<BellSlot>) => setSlots(slots.map((s, at) => (at === i ? { ...s, ...patch } : s)));
  const add = (after: number) => { wanted.current = `[data-slot-name="${after + 1}"]`; setSlots(addAfter(slots, after)); };
  useEffect(() => {
    if (wanted.current === null) return;
    const next = list.current?.querySelector<HTMLElement>(wanted.current);
    wanted.current = null;
    next?.focus();
    if (next instanceof HTMLInputElement) next.select();
  }, [slots]);

  const remove = async () => {
    const inUse = daysUsing(school, schedule.id);
    if (inUse.some((d) => d.date >= today)) {
      toast(`${plural(uses.length, "one-off day")} still ${uses.length === 1 ? "runs" : "run"} to these. Change ${uses.length === 1 ? "that" : "those"} first.`, { tone: "danger" });
      return;
    }
    const who = schedule.yearGroups.length ? `${sayYears(schedule.yearGroups)} won’t have any bells, so ${students ? `${plural(students, "student")} will see a blank day and ` : ""}nobody in ${schedule.yearGroups.length === 1 ? "it" : "them"} can sign up. ` : "";
    if (!(await confirm({ title: `Remove “${schedule.name}”?`, body: `${who}Nothing happens until you save.`, action: "Remove", danger: true }))) return;
    router.push("/admin/bells");
    // Days that ran to them and are over don't need them any more either.
    editSchool((s) => ({ ...s, schedules: s.schedules.filter((b) => b.id !== schedule.id), days: s.days.filter((d) => d.scheduleId !== schedule.id) }));
  };
  const putBack = () => {
    if (old) return edit(old);
    router.push("/admin/bells");
    editSchool((s) => ({ ...s, schedules: s.schedules.filter((b) => b.id !== schedule.id), days: s.days.filter((d) => d.scheduleId !== schedule.id) }));
  };
  const closed = YEARS.some((y) => !school.schedules.some((s) => s.yearGroups.includes(y)));

  return (
    <>
      <PageHeader
        className="mb-5" title={schedule.name.trim() || "Bells"}
        subtitle={problems.length ? "Something needs fixing before these can be saved" : [saySchedule(schedule), schedule.yearGroups.length ? plural(students, "student") : null].filter(Boolean).join(", ")}
        actions={
          <Menu
            label="These bells" placement="bottom-end"
            trigger={(props) => <IconButton {...props} label="More"><Ellipsis size={20} /></IconButton>}
            items={[
              { label: "Copy for another year", icon: <Copy size={16} />, disabled: !closed || problems.length > 0, onSelect: () => setCopying(true) },
              { label: old ? "Put back how it was" : "Throw these away", icon: <RotateCcw size={16} />, disabled: !changed, onSelect: putBack },
              { label: "Remove", icon: <Trash2 size={16} />, danger: true, apart: true, onSelect: () => void remove() },
            ]}
          />
        }
      />
      {!old && schedule.yearGroups.length > 0 && <Notice className="mb-5 max-w-[46rem]">These are new. Check every time against {sayYears(schedule.yearGroups)}’s real bells: students can sign up as soon as you save.</Notice>}

      <div className="sticky top-0 z-10 -mx-3 mb-2 bg-ground px-3 pt-3 pb-1">
        <DayStrip slots={slots} hours clock24={clock24} on={on} wrong={new Set(problems.map((p) => p.slot))} />
      </div>

      {lost.map(({ slot, students: n }) => (
        <Notice
          key={slot.id} tone="danger" className="my-3 max-w-[46rem]"
          action={<Button size="sm" onClick={() => setSlots(sortSlots([...slots, slot]))}>Put {slot.label} back</Button>}
        >
          {plural(n, "student has", "students have")} a class in {slot.label} (code {slot.id}), which would disappear from {n === 1 ? "their timetable" : "their timetables"}.
        </Notice>
      ))}

      <div className="slots" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOn(null); }}>
        <div className="slots__grid">
          <div aria-hidden className="slots__head"><span>Code</span><span>Name</span><span>Starts</span><span>Ends</span><span>What it is</span><span /><span /></div>
          <ol ref={list} aria-label="The day, in order">
            {slots.map((slot, i) => (
              <SlotRow
                key={i} slot={slot} index={i} last={i === slots.length - 1}
                problems={problems.filter((p) => p.slot === i)} doubts={doubts.filter((d) => d.slot === i).map((d) => d.message)}
                onChange={(patch) => change(i, patch)}
                onFix={(p) => setSlots(p.sort ? sortSlots(slots) : pushFrom(slots, i, p.push ?? 0))}
                onAdd={() => add(i)}
                onMove={(by) => { wanted.current = `li:nth-child(${i + by + 1}) .slots__menu`; setSlots(swapWithNext(slots, by === 1 ? i : i - 1)); }}
                onRemove={() => setSlots(slots.filter((_, at) => at !== i))}
                onFocus={() => setOn(i)}
              />
            ))}
          </ol>
          {!slots.length && <p className="border-b border-line py-4 text-fg-2">There’s nothing in the day yet.</p>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button size="sm" icon={<Plus size={15} />} disabled={slots.length >= 20} onClick={() => add(slots.length - 1)}>Add to the end</Button>
        <p className="min-w-0 flex-[1_1_16rem] text-small text-pretty text-fg-3">The code is what the school’s portal prints beside each period, such as 1 or R1. It ties students’ classes to the day, so leave it alone unless the portal’s has changed.</p>
      </div>

      <div className="mt-9 grid max-w-[46rem] gap-7 border-t border-line pt-7">
        <Field label="Name" hint="Only admins see this." error={schedule.name.trim() ? null : "It needs a name."}><Input value={schedule.name} maxLength={60} onChange={(e) => edit({ name: e.target.value })} className="w-full max-w-sm" /></Field>
        <Years schedule={schedule} school={school} onChange={(yearGroups) => edit({ yearGroups })} />
        {uses.length > 0 && (
          <div>
            <p className="mb-1 text-small font-medium">Days that run to these</p>
            <ul className="text-fg-2">{uses.map((r) => <li key={r.from}>{mediumDate(r.from)}{r.to !== r.from && ` to ${mediumDate(r.to)}`}: {r.day.label}</li>)}</ul>
          </div>
        )}
      </div>
      <OpenYearDialog open={copying} school={school} from={schedule.id} onClose={() => setCopying(false)} />
    </>
  );
};

const Contents = ({ id }: { id: string }) => {
  const { value } = useSchoolDraft();
  if (!value) return null;
  const schedule = value.school.schedules.find((s) => s.id === id);
  if (!schedule) {
    return <EmptyState title="Those bells aren’t here" action={<Button variant="primary" href="/admin/bells">See all the bells</Button>}>They may have been removed, or they were new and never saved.</EmptyState>;
  }
  return <Editor schedule={schedule} school={value.school} saved={value.saved} usage={value.usage} />;
};

/** One day's bells: every period in a row that can be typed in, drawn to scale above. */
export const ScheduleEditor = ({ id }: { id: string }) => {
  const fetched = useSchoolDraft();
  return (
    <>
      <Link href="/admin/bells" className="press hit -ml-2 mb-2 inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-small font-medium text-fg-2 hover:bg-wash hover:text-fg"><ArrowLeft size={15} aria-hidden />Bells and dates</Link>
      <Loaded parts={[fetched]} retry={() => void resource.refresh()} skeleton={<BellsSkeleton />}><Contents id={id} /></Loaded>
    </>
  );
};
