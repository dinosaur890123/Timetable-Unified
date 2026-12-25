"use client";

import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import type { Announcement } from "@/lib/api/contract";
import { api } from "@/lib/client/api";
import { store, useClock24 } from "@/lib/client/app";
import { announcements, asApiError, audit, noteRefusal, useResource } from "@/lib/client/admin/data";
import { clockOf } from "@/lib/client/admin/bells";
import { exactly } from "@/lib/client/admin/words";
import { fromSydney, nowMs, useMinute, useToday } from "@/lib/client/clock";
import { longDate, plural } from "@/lib/client/format";
import { addDays, sydneyTime, weekdayOf } from "@/lib/timetable/time";
import { Announcements } from "../app/Announcements";
import { Button } from "../ui/Button";
import { Segmented } from "../ui/Choices";
import { confirm } from "../ui/Confirm";
import { cx } from "../ui/cx";
import { Field, Input, Select, Textarea } from "../ui/Field";
import { Dialog, useLast } from "../ui/Modal";
import { EmptyState, Notice, PageHeader, Skeleton } from "../ui/Page";
import { toast } from "../ui/Toast";
import { FormFooter } from "./FormFooter";
import { Loaded } from "./Loaded";

type When = { date: string; time: string };
const split = (iso: string): When => {
  const { date, minutes } = sydneyTime(new Date(iso));
  return { date, time: clockOf(Math.floor(minutes)) };
};
const join = ({ date, time }: When): string | null => {
  const at = date && time ? fromSydney(`${date}T${time}`) : null;
  return at === null ? null : new Date(at).toISOString();
};

/** This device's clock can be a few seconds ahead, and "straight away" shouldn't mean "in a few seconds". */
const A_MOMENT = 5_000;

type Until = "today" | "week" | "open" | "pick";
/** The Friday of this week, or of the next one once this week's is over. */
const friday = (date: string) => addDays(date, (5 - weekdayOf(date) + 7) % 7);

const Form = ({ editing, onClose }: { editing: Announcement | null; onClose: () => void }) => {
  const today = useToday();
  const clock24 = useClock24();
  const [title, setTitle] = useState(editing?.title ?? "");
  const [body, setBody] = useState(editing?.body ?? "");
  const [tone, setTone] = useState<Announcement["tone"]>(editing?.tone ?? "info");
  const started = editing ? Date.parse(editing.startsAt) <= nowMs() : false;
  const [from, setFrom] = useState<"now" | "pick">(editing && !started ? "pick" : "now");
  const [start, setStart] = useState<When>(() => (editing && !started ? split(editing.startsAt) : { date: addDays(today, 1), time: "07:00" }));
  const [until, setUntil] = useState<Until>(editing ? (editing.endsAt ? "pick" : "open") : "today");
  const [end, setEnd] = useState<When>(() => (editing?.endsAt ? split(editing.endsAt) : { date: addDays(today, 1), time: "16:00" }));
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = editing && stateOf(editing, nowMs());

  const startsAt = from === "pick" ? join(start) : editing && started ? editing.startsAt : new Date(nowMs() - A_MOMENT).toISOString();
  const base = startsAt ? sydneyTime(new Date(startsAt)).date : today;
  const endsAt = until === "open" ? null : join(until === "today" ? { date: base, time: "23:59" } : until === "week" ? { date: friday(base), time: "23:59" } : end);
  const missing = {
    title: title.trim() ? null : "Give it a title.",
    start: startsAt ? null : "Choose a day and time.",
    end: until !== "open" && !endsAt ? "Choose a day and time." : endsAt && startsAt && endsAt <= startsAt ? "It ends before it starts." : endsAt && Date.parse(endsAt) <= nowMs() ? "That’s already gone, so nobody would see it." : null,
  };
  const draft: Announcement = { id: "preview", title: title.trim() || "Your title", body: body.trim(), tone, startsAt: startsAt ?? "", endsAt, createdAt: "" };

  const save = async () => {
    setAsked(true);
    if (missing.title || missing.start || missing.end || !startsAt) return;
    setBusy(true);
    setError(null);
    const input: Omit<Announcement, "id" | "createdAt"> = { title: title.trim(), body: body.trim(), tone, startsAt, endsAt };
    try {
      if (editing) {
        const { announcement } = await api.admin.patchAnnouncement(editing.id, input);
        announcements.put((list) => list.map((a) => (a.id === editing.id ? announcement : a)));
      } else {
        const { announcement } = await api.admin.addAnnouncement(input);
        announcements.put((list) => [announcement, ...list]);
      }
      void store.refresh();
      void audit.refresh();
      onClose();
      toast(editing ? "Announcement changed" : Date.parse(startsAt) <= nowMs() ? "Announced" : `It’ll show from ${exactly(startsAt, nowMs(), clock24)}`);
    } catch (failure) {
      noteRefusal(failure);
      setError(asApiError(failure).message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!editing) return;
    if (state !== "over" && !(await confirm({ title: `Remove “${editing.title}”?`, body: state === "now" ? "It goes from everyone’s Today the next time their app catches up." : "Nobody has seen it yet, and nobody will.", action: "Remove", danger: true }))) return;
    setRemoving(true);
    try {
      await removeOne(editing);
      onClose();
      toast("Announcement removed");
    } catch (failure) {
      noteRefusal(failure);
      setError(asApiError(failure).message);
      setRemoving(false);
    }
  };

  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
      <Field label="Title" error={asked ? missing.title : null}><Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} data-autofocus={editing ? undefined : ""} /></Field>
      <Field label="More, if it needs it" hint={body.length > 480 ? `${plural(600 - body.length, "letter")} left` : undefined}><Textarea value={body} maxLength={600} rows={3} onChange={(e) => setBody(e.target.value)} /></Field>
      <div className="grid gap-1.5">
        <span className="text-small font-medium">What kind</span>
        <Segmented label="What kind" value={tone} onChange={setTone} options={[{ value: "info", label: "Good to know" }, { value: "warning", label: "Watch out" }]} />
      </div>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          {editing && started ? (
            <div><p className="text-small font-medium">From</p><p className="mt-3.5 text-fg-2 first-letter:uppercase">{exactly(editing.startsAt, nowMs(), clock24)}</p></div>
          ) : (
            <Field className="content-start" label="From"><Select value={from} onChange={(e) => setFrom(e.target.value as "now" | "pick")}><option value="now">Straight away</option><option value="pick">A day and time</option></Select></Field>
          )}
          <Field className="content-start" label="Until" error={until === "pick" ? null : missing.end}>
            <Select value={until} onChange={(e) => setUntil(e.target.value as Until)}>
              <option value="today">{from === "pick" && base !== today ? "The end of that day" : "The end of today"}</option>
              <option value="week">The end of Friday</option>
              <option value="pick">A day and time</option>
              <option value="open">You remove it</option>
            </Select>
          </Field>
        </div>
        {from === "pick" && <Pick label="From" value={start} min={today} onChange={setStart} error={asked ? missing.start : null} />}
        {until === "pick" && <Pick label="Until" value={end} min={base} onChange={setEnd} error={missing.end} />}
      </div>
      <div>
        <p className="mb-2 text-small font-medium">What students see, at the top of Today</p>
        <div inert className="rounded-block bg-ground px-4 py-3.5"><Announcements items={[draft]} /></div>
        {editing && started && <p className="mt-2 text-small text-pretty text-fg-3">Anyone who’s already dismissed it won’t see it again. If it matters, remove this and make a new one.</p>}
      </div>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <FormFooter left={editing && <Button variant="danger" busy={removing} onClick={() => void remove()}>Remove</Button>}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" busy={busy}>{editing ? "Save" : from === "now" ? "Announce" : "Schedule"}</Button>
      </FormFooter>
    </form>
  );
};

const Pick = ({ label, value, min, onChange, error }: { label: string; value: When; min: string; onChange: (value: When) => void; error: string | null }) => (
  <div className="grid gap-x-3 sm:grid-cols-[3rem_minmax(0,1fr)]">
    <span aria-hidden className="text-small text-fg-2 max-sm:mb-1.5 sm:pt-2.5">{label}</span>
    <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-2">
      <Input type="date" aria-label={`${label}, day`} aria-invalid={error ? true : undefined} value={value.date} min={min} onChange={(e) => onChange({ ...value, date: e.target.value })} className="px-2.5" />
      <Input type="time" aria-label={`${label}, time`} aria-invalid={error ? true : undefined} value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} className="px-2.5" />
    </div>
    {error ? <p role="alert" className="mt-1.5 text-small text-danger sm:col-start-2">{error}</p> : value.date && <p className="mt-1.5 text-small text-fg-3 sm:col-start-2">{longDate(value.date)}</p>}
  </div>
);

const removeOne = async (item: Announcement) => {
  await api.admin.deleteAnnouncement(item.id);
  announcements.put((list) => list.filter((a) => a.id !== item.id));
  void store.refresh();
  void audit.refresh();
};

const Item = ({ item, state, clock24, onEdit }: { item: Announcement; state: State; clock24: boolean; onEdit: () => void }) => {
  const say = (iso: string) => exactly(iso, nowMs(), clock24);
  const when = state === "now" ? (item.endsAt ? `Until ${say(item.endsAt)}` : "Until it’s removed") : state === "later" ? `From ${say(item.startsAt)}${item.endsAt ? `, until ${say(item.endsAt)}` : ""}` : `Ended ${say(item.endsAt!).replace(/^the /, "at the ")}`;
  return (
    <li className="border-b border-line last:border-0">
      <button type="button" onClick={onEdit} className="-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-4 rounded-control px-3 py-3.5 text-left transition-colors duration-150 hover:bg-wash">
        <span aria-hidden className={cx("mt-[0.4375rem] size-2 shrink-0 self-start rounded-full", state === "over" ? "bg-edge" : item.tone === "warning" ? "bg-warn" : "bg-accent")} />
        <span className={cx("-ml-1 min-w-0 flex-1 text-pretty [overflow-wrap:anywhere]", state === "over" && "text-fg-3")}>
          <span className="block font-medium">{item.title}</span>
          {item.body && <span className={cx("block whitespace-pre-line", state !== "over" && "text-fg-2")}>{item.body}</span>}
          <span className="mt-1 block text-small text-fg-3 tabular-nums">{when}</span>
        </span>
        <ChevronRight size={16} aria-hidden className="shrink-0 text-fg-3" />
      </button>
    </li>
  );
};
type State = "now" | "later" | "over";
const stateOf = ({ startsAt, endsAt }: Announcement, now: number): State => (endsAt !== null && Date.parse(endsAt) <= now ? "over" : Date.parse(startsAt) > now ? "later" : "now");

const Contents = ({ onWrite }: { onWrite: (item: Announcement | null) => void }) => {
  const { data } = useResource(announcements);
  const clock24 = useClock24();
  useMinute(); // so one that ends while this is open moves down by itself
  if (!data) return null;
  const now = nowMs();
  const which = (state: State) => data.filter((a) => stateOf(a, now) === state);
  const groups: { title: string; state: State; items: Announcement[] }[] = [
    { title: "Showing now", state: "now", items: which("now") },
    { title: "Coming up", state: "later", items: which("later").sort((a, b) => a.startsAt.localeCompare(b.startsAt)) },
    { title: "Over", state: "over", items: which("over") },
  ];
  if (!data.length) {
    return (
      <EmptyState title="Nothing’s been announced" action={<Button variant="primary" onClick={() => onWrite(null)}>Write one</Button>}>
        Announcements go at the top of everyone’s Today, until they end or someone dismisses them.
      </EmptyState>
    );
  }
  return (
    <div className="grid max-w-[46rem] gap-8">
      {groups.map(({ title, state, items }) => (items.length > 0 || state === "now") && (
        <section key={state} aria-label={title}>
          <h2 className="border-b border-line pb-2.5 text-lead font-semibold">{title}</h2>
          {items.length ? <ul>{items.map((item) => <Item key={item.id} item={item} state={state} clock24={clock24} onEdit={() => onWrite(item)} />)}</ul> : <p className="py-4 text-fg-2">Nothing. Everyone’s Today starts with their day.</p>}
        </section>
      ))}
      {groups[0].items.length > 2 && <Notice>That’s {groups[0].items.length} at once. On a phone they push the day down the screen, so remove what’s no longer needed.</Notice>}
    </div>
  );
};

/** What everyone sees at the top of Today, and what they will. */
export const AnnouncementsScreen = () => {
  const list = useResource(announcements);
  const [writing, setWriting] = useState<{ item: Announcement | null } | null>(null);
  const last = useLast(writing);
  return (
    <>
      <PageHeader
        className="mb-7 flex-wrap max-md:mb-5" title="Announcements" subtitle="At the top of everyone’s Today"
        actions={list.data && list.data.length > 0 && <Button variant="primary" icon={<Plus size={16} />} onClick={() => setWriting({ item: null })}><span>New<span className="max-sm:hidden"> announcement</span></span></Button>}
      />
      <Loaded parts={[list]} retry={() => void announcements.refresh()} skeleton={<div className="grid max-w-[46rem] gap-3"><Skeleton className="h-6 w-32" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>}>
        <Contents onWrite={(item) => setWriting({ item })} />
      </Loaded>
      <Dialog open={writing !== null} onClose={() => setWriting(null)} width="32rem" title={last?.item ? "Edit announcement" : "New announcement"}>
        <Form key={`${last?.item?.id}${writing === null}`} editing={last?.item ?? null} onClose={() => setWriting(null)} />
      </Dialog>
    </>
  );
};
