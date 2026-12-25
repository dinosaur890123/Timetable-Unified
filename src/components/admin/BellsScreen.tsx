"use client";

import { CalendarPlus, ChevronRight, Clock4 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { SchoolUsage } from "@/lib/api/contract";
import { useClock24 } from "@/lib/client/app";
import { editSchool, school as resource, useSchoolDraft } from "@/lib/client/admin/draft";
import { daysUsing, nextTerm, sayWho, settleLetter, sortTerms, weekNow, YEARS } from "@/lib/client/admin/school";
import { useToday } from "@/lib/client/clock";
import { curly, dateRange, longDate, mediumDate, plural } from "@/lib/client/format";
import { joinDays, saySchedule, sayYears, termName, type DayRange } from "@/lib/timetable/changes";
import { supportedYears, weekLetterAt } from "@/lib/timetable/engine";
import { addDays, mondayOf } from "@/lib/timetable/time";
import type { BellSchedule, SchoolData, Term, Week } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { PageHeader, Skeleton } from "../ui/Page";
import { DayDialog, EarlyDialog } from "./DayDialogs";
import { DayStrip, spanOf } from "./DayStrip";
import { Loaded } from "./Loaded";
import { OpenYearDialog } from "./OpenYearDialog";
import { TermCalendar } from "./TermCalendar";
import { TermSheet } from "./TermSheet";

const other = (letter: Week): Week => (letter === "A" ? "B" : "A");
const an = (letter: Week) => (letter === "A" ? "an A week" : "a B week");

/** Every row that opens something: the whole width can be pressed, with an arrow to say so. */
const ROW = "-mx-3 flex min-h-13 w-[calc(100%+1.5rem)] items-center gap-4 rounded-control px-3 py-3 text-left transition-colors duration-150 hover:bg-wash";

const Group = ({ id, title, about, action, children }: { id?: string; title: string; about: ReactNode; action?: ReactNode; children: ReactNode }) => (
  <section id={id} aria-label={title} className="scroll-mt-6 border-t border-line pt-7 pb-9 max-md:pt-6 max-md:pb-7">
    <div className="mb-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-[1_1_18rem]">
        <h2 className="text-heading font-semibold">{title}</h2>
        <p className="mt-0.5 max-w-[36rem] text-small text-pretty text-fg-3">{about}</p>
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
    {children}
  </section>
);

/** Lists open with what matters now. What's over is one press away. */
const Earlier = ({ count, what, open, onToggle }: { count: number; what: string; open: boolean; onToggle: () => void }) =>
  count === 0 ? null : <Button variant="ghost" size="sm" className="mt-2 -ml-3" onClick={onToggle}>{open ? `Hide earlier ${what}s` : plural(count, `earlier ${what}`)}</Button>;

// ---- Which week it is -------------------------------------------------------------------------------------------------------------

/** The question an admin can answer and the calendar can't: is this week really a B week? */
const WhichWeek = ({ school, usage, today, onEdit }: { school: SchoolData; usage: SchoolUsage; today: string; onEdit: (term: Term) => void }) => {
  const now = weekNow(school, today);
  if (!now) return null;
  const { term, date, letter, number, current, checked, before } = now;
  const nextWeek = mondayOf(date) === addDays(mondayOf(today), 7);
  const title = current ? `This is week ${number}${letter}` : nextWeek ? `Next week is week ${number}${letter}` : `${term.name} starts on week ${number}${letter}`;
  const swapped = usage.years.reduce((n, y) => n + y.swapped, 0);
  const timetables = usage.years.reduce((n, y) => n + y.timetables, 0);
  const settle = (is: Week) => editSchool((s) => ({ ...s, terms: s.terms.map((t) => (t.id === term.id ? settleLetter(t, date, is) : t)) }));
  return (
    <section aria-label="Which week it is" className="mb-9 grid items-start gap-x-14 gap-y-7 md:grid-cols-[minmax(0,1fr)_19rem] max-md:mb-7">
      <div>
        <h2 className="text-heading font-semibold">{title}</h2>
        {!current && !nextWeek && <p className="mt-1 text-fg-2">Students are back on {longDate(date)}.</p>}
        {checked ? (
          <p className="mt-1 text-pretty text-fg-2">That’s been checked against the school’s calendar.</p>
        ) : (
          <p className="mt-1 text-pretty text-fg-2">That’s a guess until someone checks it against the school’s calendar. If it’s wrong, everyone sees the other week’s classes.</p>
        )}
        {swapped > 0 && <p className="mt-2 text-pretty text-fg-2">{swapped} of {plural(timetables, "student")} {swapped === 1 ? "has" : "have"} swapped weeks in their own settings{swapped * 5 >= timetables ? ", which suggests it’s the wrong way round" : ""}.</p>}
        {!checked && before && !current && <p className="mt-2 text-pretty text-fg-2">{before.term.name} ended on {an(before.letter)}.</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          {checked ? (
            <Button size="sm" onClick={() => settle(other(letter))}>No, it’s {an(other(letter))}</Button>
          ) : (
            <>
              <Button variant="primary" onClick={() => settle(letter)}>Yes, it’s {an(letter)}</Button>
              <Button onClick={() => settle(other(letter))}>No, it’s {an(other(letter))}</Button>
            </>
          )}
          <Button size={checked ? "sm" : "md"} variant="ghost" className="max-md:-ml-4" onClick={() => onEdit(term)}>Change {term.name}’s dates</Button>
        </div>
      </div>
      <TermCalendar term={term} days={school.days} today={today} />
    </section>
  );
};

// ---- Bells ----------------------------------------------------------------------------------------------------------------------------

const ScheduleRow = ({ schedule, about, span, changed }: { schedule: BellSchedule; about: string; span: { from: number; to: number }; changed: "new" | "changed" | null }) => (
  <li className="border-b border-line last:border-0">
    <Link href={`/admin/bells/${schedule.id}`} className={ROW}>
      <span className="grid min-w-0 flex-1 items-center gap-x-8 gap-y-2 sm:grid-cols-[13rem_minmax(0,1fr)]">
        <span className="min-w-0">
          <span className="block font-medium">{schedule.name || "No name yet"}{changed && <Unsaved fresh={changed === "new"} />}</span>
          <span className="block text-small text-fg-3 tabular-nums">{about}</span>
        </span>
        <DayStrip slots={schedule.slots} span={span} thin />
      </span>
      <ChevronRight size={16} aria-hidden className="shrink-0 text-fg-3" />
    </Link>
  </li>
);
/** Beside anything that's different from what students have. */
const Unsaved = ({ fresh }: { fresh?: boolean }) => <span className="font-normal text-warn"> {fresh ? "new" : "changed"}</span>;
const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

const Bells = ({ school, saved, usage, today }: { school: SchoolData; saved: SchoolData; usage: SchoolUsage; today: string }) => {
  const [opening, setOpening] = useState(false);
  const usual = school.schedules.filter((s) => s.yearGroups.length);
  const oneOff = school.schedules.filter((s) => !s.yearGroups.length);
  const closed = YEARS.filter((y) => !supportedYears(school).includes(y));
  const span = spanOf(...school.schedules.map((s) => s.slots));
  const changed = (s: BellSchedule) => {
    const was = saved.schedules.find((x) => x.id === s.id);
    return !was ? "new" : differs(s, was) ? "changed" : null;
  };
  const students = (years: number[]) => usage.years.filter((y) => years.includes(y.yearGroup)).reduce((n, y) => n + y.students, 0);
  const uses = (id: string) => {
    const days = daysUsing(school, id).filter((d) => d.date >= today).length;
    return days ? `Used on ${plural(days, "day")} coming up` : "Not on any day coming up";
  };
  return (
    <Group
      title="Bells" about="The usual day for each year group. A year can use Synchron once it has bells here."
      action={closed.length > 0 && <Button size="sm" onClick={() => setOpening(true)}>Open another year</Button>}
    >
      <ul className="border-t border-line">
        {usual.map((s) => {
          const names = sayYears(s.yearGroups);
          return <ScheduleRow key={s.id} schedule={s} span={span} changed={changed(s)} about={`${names === s.name ? "" : `${names}, `}${plural(students(s.yearGroups), "student")}, ${saySchedule(s).split(", ")[0]}`} />;
        })}
        {closed.length > 0 && (
          <li className="py-3.5 text-small text-pretty text-fg-3">{usual.length ? `${sayYears(closed)} ${closed.length === 1 ? "has" : "have"} no bells yet, so nobody in ${closed.length === 1 ? "it" : "them"} can sign up.` : "No year has bells yet, so nobody can sign up."}</li>
        )}
      </ul>
      {oneOff.length > 0 && (
        <>
          <h3 className="mt-4 mb-2 text-small font-medium text-fg-3">For one-off days</h3>
          <ul className="border-t border-line">{oneOff.map((s) => <ScheduleRow key={s.id} schedule={s} span={span} changed={changed(s)} about={uses(s.id)} />)}</ul>
        </>
      )}
      <OpenYearDialog open={opening} school={school} onClose={() => setOpening(false)} />
    </Group>
  );
};

// ---- One-off days ------------------------------------------------------------------------------------------------------------------------

const KIND = { off: "No school", bells: "Different bells", note: "Note" } as const;

const Days = ({ school, saved, today, onEdit, action }: { school: SchoolData; saved: SchoolData; today: string; onEdit: (range: DayRange) => void; action: ReactNode }) => {
  const [showEarlier, setShowEarlier] = useState(false);
  const ranges = useMemo(() => joinDays(school.days), [school.days]);
  const earlier = ranges.filter((r) => r.to < today);
  const coming = ranges.filter((r) => r.to >= today);
  const isNew = (range: DayRange) => range.days.some((d) => !saved.days.some((s) => !differs(s, d)));
  const row = (range: DayRange) => {
    const bells = school.schedules.find((s) => s.id === range.day.scheduleId);
    const over = range.to < today;
    return (
      <li key={`${range.from}${range.day.type}${range.day.label}${range.day.yearGroups?.join() ?? ""}`} className="border-b border-line last:border-0">
        <button type="button" onClick={() => onEdit(range)} className={ROW}>
          <span className="grid min-w-0 flex-1 items-baseline gap-x-6 sm:grid-cols-[8.5rem_minmax(0,1fr)_minmax(0,1.15fr)]">
            <span className={cx("tabular-nums", over ? "text-fg-3" : "text-fg-2")}>{range.from === range.to ? `${mediumDate(range.from)}${range.from.slice(0, 4) === today.slice(0, 4) ? "" : ` ${range.from.slice(0, 4)}`}` : dateRange(range.from, range.to)}</span>
            <span className={cx("font-medium [overflow-wrap:anywhere]", over && "text-fg-3")}>{curly(range.day.label)}{!over && isNew(range) && <Unsaved fresh />}</span>
            <span className="text-fg-3 tabular-nums max-sm:text-small">
              {[range.day.type === "bells" && bells ? saySchedule(bells).split(", ")[0] : KIND[range.day.type], range.day.yearGroups?.length ? sayWho(range.day.yearGroups) : null].filter(Boolean).join(", ")}
            </span>
          </span>
          <ChevronRight size={16} aria-hidden className="shrink-0 text-fg-3" />
        </button>
      </li>
    );
  };
  return (
    <Group title="One-off days" about="Public holidays, pupil-free days, and days that run to different bells." action={action}>
      <ul className="border-t border-line">
        {showEarlier && earlier.map(row)}
        {coming.map(row)}
        {!coming.length && <li className="py-3.5 text-fg-2">Nothing coming up. Every school day runs to the usual bells.</li>}
      </ul>
      <Earlier count={earlier.length} what="day" open={showEarlier} onToggle={() => setShowEarlier(!showEarlier)} />
    </Group>
  );
};

// ---- Terms -------------------------------------------------------------------------------------------------------------------------------

const Terms = ({ school, saved, today, onEdit }: { school: SchoolData; saved: SchoolData; today: string; onEdit: (term: Term, fresh?: boolean) => void }) => {
  const [showEarlier, setShowEarlier] = useState(false);
  const terms = sortTerms(school.terms);
  const was = (id: string) => saved.terms.find((t) => t.id === id);
  const earlier = terms.filter((t) => t.end < today);
  const coming = terms.filter((t) => t.end >= today);
  const row = (term: Term) => {
    const over = term.end < today;
    return (
      <li key={term.id} className="border-b border-line last:border-0">
        <button type="button" onClick={() => onEdit(term)} className={ROW}>
          <span className="grid min-w-0 flex-1 items-baseline gap-x-6 sm:grid-cols-[8.5rem_minmax(0,1fr)_minmax(0,1.15fr)]">
            <span className={cx("font-medium", over && "text-fg-3")}>{termName(term)}{differs(term, was(term.id)) && <Unsaved fresh={!was(term.id)} />}</span>
            <span className={cx("tabular-nums", over ? "text-fg-3" : "text-fg-2")}>{mediumDate(term.start)} to {mediumDate(term.end)}</span>
            <span className="text-fg-3 max-sm:text-small">Starts on week {weekLetterAt(term, term.start)}{term.letterChecked ? "" : over ? "" : ", not checked"}</span>
          </span>
          <ChevronRight size={16} aria-hidden className="shrink-0 text-fg-3" />
        </button>
      </li>
    );
  };
  return (
    <Group id="terms" title="Terms" about="When students are at school, and which weeks are A and B." action={<Button size="sm" onClick={() => onEdit(nextTerm(school.terms, today), true)}>Add a term</Button>}>
      <ul className="border-t border-line">
        {showEarlier && earlier.map(row)}
        {coming.map(row)}
        {!coming.length && <li className="py-3.5 text-fg-2">No terms coming up, so nobody has any classes showing. Add the next one.</li>}
      </ul>
      <Earlier count={earlier.length} what="term" open={showEarlier} onToggle={() => setShowEarlier(!showEarlier)} />
    </Group>
  );
};

// ---- The page --------------------------------------------------------------------------------------------------------------------------------

export const BellsSkeleton = () => (
  <>
    <div className="mb-8"><Skeleton className="h-10 w-72 max-w-full max-md:h-9" /><Skeleton className="mt-1 h-5.5 w-64 max-w-full" /></div>
    <div className="grid gap-x-14 gap-y-7 md:grid-cols-[minmax(0,1fr)_19rem]"><Skeleton className="h-40" /><Skeleton className="h-72" /></div>
    <Skeleton className="mt-10 h-64" />
  </>
);

const Contents = () => {
  const { value } = useSchoolDraft();
  const today = useToday();
  useClock24();
  const [term, setTerm] = useState<{ term: Term; fresh: boolean } | null>(null);
  const [day, setDay] = useState<{ range: DayRange | null } | null>(null);
  const [early, setEarly] = useState(false);
  if (!value) return null;
  const { school, saved, usage } = value;
  const open = supportedYears(school).length > 0;
  return (
    <>
      <PageHeader className="mb-8 max-md:mb-6" title="Bells and dates" subtitle="Every student’s day is worked out from these. Nothing changes until you save." />
      <div className="max-w-[56rem]">
        <WhichWeek school={school} usage={usage} today={today} onEdit={(t) => setTerm({ term: t, fresh: false })} />
        <Days
          school={school} saved={saved} today={today} onEdit={(range) => setDay({ range })}
          action={
            <>
              <Button size="sm" icon={<Clock4 size={15} />} disabled={!open} onClick={() => setEarly(true)}>Early finish</Button>
              <Button size="sm" icon={<CalendarPlus size={15} />} onClick={() => setDay({ range: null })}>Add a day</Button>
            </>
          }
        />
        <Bells school={school} saved={saved} usage={usage} today={today} />
        <Terms school={school} saved={saved} today={today} onEdit={(t, fresh = false) => setTerm({ term: t, fresh })} />
      </div>
      <TermSheet editing={term} school={school} onClose={() => setTerm(null)} />
      <DayDialog editing={day} school={school} onClose={() => setDay(null)} />
      <EarlyDialog open={early} school={school} onClose={() => setEarly(false)} />
    </>
  );
};

/** Which week it is, what's different about any day, and the usual bells and terms underneath it all. */
export const BellsScreen = () => {
  const fetched = useSchoolDraft();
  return <Loaded parts={[fetched]} retry={() => void resource.refresh()} skeleton={<BellsSkeleton />}><Contents /></Loaded>;
};
