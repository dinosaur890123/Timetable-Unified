"use client";

import { Download, ImageUp, LogOut, Pencil } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { forgetDevice } from "@/lib/client/account";
import { api, messageFor } from "@/lib/client/api";
import { patchPrefs, store, useAppState, useBundle, useDayContext, usePrefs } from "@/lib/client/app";
import { useToday } from "@/lib/client/clock";
import { plural } from "@/lib/client/format";
import { leaveFor } from "@/lib/client/navigate";
import { cycleAt } from "@/lib/client/week";
import type { Prefs } from "@/lib/api/contract";
import { scheduleFor, schoolYearFor, supportedYears } from "@/lib/timetable/engine";
import type { Week } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { Segmented, Switch } from "../ui/Choices";
import { confirm } from "../ui/Confirm";
import { cx } from "../ui/cx";
import { Field, Input, Select } from "../ui/Field";
import { Dialog } from "../ui/Modal";
import { PageHeader, Row, Section } from "../ui/Page";
import { toast } from "../ui/Toast";
import { TOUCH_ONLY, useMedia } from "../ui/useMedia";
import { changeYear } from "./change-year";
import { useInstall } from "./install";
import { leave } from "./Shell";
import { setUi } from "./ui-state";

const ACCENTS: { id: Prefs["accent"]; name: string }[] = [
  { id: "blue", name: "Gold" }, { id: "coral", name: "Coral" }, { id: "moss", name: "Moss" }, { id: "plum", name: "Plum" }, { id: "amber", name: "Amber" }, { id: "ink", name: "Ink" },
];

const AccentPicker = ({ value }: { value: Prefs["accent"] }) => {
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Accent" className="-mr-2 flex">
      {ACCENTS.map((a) => (
        <label key={a.id} data-accent={a.id} data-tip={a.name} className="group relative grid size-10 cursor-pointer place-items-center rounded-full has-focus-visible:outline-2 has-focus-visible:outline-accent-ink pointer-coarse:size-11">
          <input type="radio" name={name} checked={a.id === value} onChange={() => patchPrefs({ accent: a.id })} aria-label={a.name} className="absolute inset-0 cursor-pointer opacity-0" />
          <span aria-hidden className={cx("size-6 rounded-full bg-accent transition-shadow duration-150", a.id === value ? "shadow-[0_0_0_2.5px_var(--ground),0_0_0_4.5px_var(--accent)]" : "group-hover:shadow-[0_0_0_2.5px_var(--ground),0_0_0_4px_var(--edge)]")} />
        </label>
      ))}
    </div>
  );
};

const Appearance = () => {
  const prefs = usePrefs();
  return (
    <Section title="Appearance">
      <Row label="Theme">
        <Segmented label="Theme" value={prefs.theme} onChange={(theme) => patchPrefs({ theme })} options={[{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
      </Row>
      <Row label="Accent"><AccentPicker value={prefs.accent} /></Row>
      <Row label="Moving day ring" hint="Off keeps it still, which is easier on the battery.">
        <Switch label="Moving day ring" checked={prefs.ambient} onChange={(ambient) => patchPrefs({ ambient })} />
      </Row>
      <Row label="24-hour time" hint={prefs.clock24 ? "Period 5 starts at 14:20" : "Period 5 starts at 2:20 pm"}>
        <Switch label="24-hour time" checked={prefs.clock24} onChange={(clock24) => patchPrefs({ clock24 })} />
      </Row>
    </Section>
  );
};

const WeekRow = ({ week, current }: { week: Week; current: boolean }) => {
  const { timetable, school, user } = useBundle();
  // Classes in a period the school has since removed are kept, but there's nowhere to see them.
  const slots = scheduleFor(school, user.yearGroup ?? 0)?.slots;
  const lessons = current ? (timetable?.lessons.filter((l) => l.week === week && (!slots || slots.some((s) => s.id === l.slotId))).length ?? 0) : 0;
  return (
    <Row label={`Week ${week}`} hint={lessons ? `${plural(lessons, "class", "classes")}` : "Not added yet"}>
      <div className="flex gap-2">
        {lessons > 0 && <Button size="sm" variant="ghost" href={`/import?week=${week}&by=hand`} icon={<Pencil size={14} />} aria-label={`Edit week ${week}`}>Edit</Button>}
        <Button size="sm" variant={lessons ? "secondary" : "primary"} href={`/import?week=${week}`} icon={<ImageUp size={15} />} aria-label={`${lessons ? "Replace" : "Add"} week ${week}`}>{lessons ? "Replace" : "Add"}</Button>
      </div>
    </Row>
  );
};

const TimetableSettings = () => {
  const { timetable, school } = useBundle();
  const context = useDayContext();
  const prefs = usePrefs();
  const today = useToday();
  const [now] = cycleAt(context, today);
  const year = schoolYearFor(school, today);
  const current = timetable?.schoolYear === year;
  const other = now.week === "A" ? "B" : "A";
  const remove = async () => {
    if (!(await confirm({ title: "Remove your timetable?", body: "Both weeks go, with the names and colours you’ve chosen. Your tasks stay.", action: "Remove timetable", danger: true }))) return;
    try {
      await store.saveTimetable(null);
      toast("Timetable removed");
    } catch (error) {
      toast(messageFor(error), { tone: "danger" });
    }
  };
  return (
    <Section title="Timetable" description={timetable && !current ? `The one you have is for ${timetable.schoolYear}, so it isn’t shown.` : `For ${year}`}>
      {(["A", "B"] as const).map((week) => <WeekRow key={week} week={week} current={current} />)}
      {now.monday && (
        <Row
          label="Swap weeks A and B"
          hint={`${now.when.startsWith("This") ? "This week is" : `The week of ${now.when.replace(/^(Next week, |From )/, "")} is`} showing as week ${now.week}. If school says it’s week ${other}, turn this ${prefs.flipWeeks ? "off" : "on"}.`}
        >
          <Switch label="Swap weeks A and B" checked={prefs.flipWeeks} onChange={(flipWeeks) => patchPrefs({ flipWeeks })} />
        </Row>
      )}
      {timetable && (
        <Row label="Remove timetable" hint="To start again from nothing.">
          <Button size="sm" variant="danger" onClick={() => void remove()}>Remove</Button>
        </Row>
      )}
    </Section>
  );
};

const NameField = () => {
  const { user } = useBundle();
  const [name, setName] = useState(user.name);
  const [saved, setSaved] = useState(false);
  const save = () => {
    const next = name.trim();
    if (!next) return setName(user.name);
    if (next === user.name) return;
    store.patchProfile({ name: next });
    setSaved(true);
  };
  return (
    <form className="flex items-center gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <span role="status" className={saved ? "text-small text-fg-3" : "sr-only"}>{saved ? "Saved" : ""}</span>
      <Input id="settings-name" value={name} maxLength={40} autoComplete="name" onChange={(e) => { setName(e.target.value); setSaved(false); }} onBlur={save} className="w-56 max-w-full" />
    </form>
  );
};

const YEARS = [7, 8, 9, 10, 11, 12];

const YearField = () => {
  const bundle = useBundle();
  const today = useToday();
  const open = supportedYears(bundle.school);
  const { yearGroup } = bundle.user;
  return (
    <Row label="Year" htmlFor="settings-year" hint={open.length > 1 ? "Your timetable comes with you. Only the bells change." : `Only Year ${open[0]} is open so far. The others need their bells first.`}>
      <Select id="settings-year" value={yearGroup ?? ""} onChange={(e) => changeYear(bundle, Number(e.target.value), today)} className="w-40">
        {YEARS.map((year) => <option key={year} value={year} disabled={year !== yearGroup && !open.includes(year)}>Year {year}{open.includes(year) ? "" : " (not yet)"}</option>)}
      </Select>
    </Row>
  );
};

const DeleteAccount = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sure = typed.trim().toLowerCase() === "delete";
  const go = async () => {
    if (!sure) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount();
      forgetDevice();
      leaveFor("/");
    } catch (e) {
      setError(messageFor(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open} onClose={onClose} title="Delete your account?"
      footer={<><Button onClick={onClose}>Keep it</Button><Button variant="danger" disabled={!sure} busy={busy} onClick={() => void go()}>Delete account</Button></>}
    >
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <p className="text-pretty text-fg-2">Your timetable, tasks and settings are deleted straight away. There’s no getting them back.</p>
        <Field label="Type “delete” to confirm" error={error}><Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} data-autofocus /></Field>
      </form>
    </Dialog>
  );
};

const Account = () => {
  const { user } = useBundle();
  const { waiting } = useAppState();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const data = await api.exportAccount();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = Object.assign(document.createElement("a"), { href: url, download: "synchron.json" });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      toast(messageFor(error), { tone: "danger" });
    }
    setBusy(false);
  };
  return (
    <Section title="Account">
      <Row label="Name" htmlFor="settings-name"><NameField /></Row>
      <Row label="Email"><span className="text-fg-2 [overflow-wrap:anywhere]">{user.email}</span></Row>
      <YearField />
      {user.role === "admin" && <Row label="You’re an admin" hint="People, bells and dates, announcements and imports."><Button size="sm" href="/admin">Open admin</Button></Row>}
      <Row label="Your data" hint="Everything Synchron has about you, as one file.">
        <Button size="sm" busy={busy} icon={<Download size={15} />} onClick={() => void download()}>Download</Button>
      </Row>
      <Row label="Sign out" hint="Also clears what’s saved on this device.">
        <Button size="sm" icon={<LogOut size={15} />} onClick={() => void leave(waiting)}>Sign out</Button>
      </Row>
      <Row label="Delete account" hint="Your timetable, tasks and settings, for good.">
        <Button size="sm" variant="danger" onClick={() => setDeleting(true)}>Delete</Button>
      </Row>
      <DeleteAccount key={String(deleting)} open={deleting} onClose={() => setDeleting(false)} />
    </Section>
  );
};

const Help = () => {
  const { how, ask } = useInstall();
  const touch = useMedia(TOUCH_ONLY);
  return (
    <Section title="Help">
      <Row label="Something wrong or missing?" hint="Bells and term dates are kept up to date by hand, so say if they’re off.">
        <Button size="sm" onClick={() => setUi({ feedback: true })}>Send feedback</Button>
      </Row>
      {how && (
        <Row label="Put Synchron on your home screen" hint={how === "ios" ? "In Safari, press Share, then Add to Home Screen." : "It opens like any other app, and works without a connection."}>
          {how === "ask" && <Button size="sm" onClick={ask}>Install</Button>}
        </Row>
      )}
      {!touch && <Row label="Keyboard shortcuts"><Button size="sm" onClick={() => setUi({ shortcuts: true })}>Show</Button></Row>}
      <Row label="Privacy" hint="What’s kept, and why."><Link href="/privacy" className="hit font-medium text-accent-ink underline-offset-4 hover:underline">Read it</Link></Row>
    </Section>
  );
};

export const SettingsScreen = () => (
  <div className="wrap">
    <PageHeader className="mb-8 max-md:mb-5" title="Settings" subtitle="Changes save as you make them" />
    <div className="max-w-[56rem]">
      <Appearance />
      <TimetableSettings />
      <Account />
      <Help />
    </div>
  </div>
);

export const SettingsSkeleton = () => (
  <div className="wrap" aria-hidden>
    <div className="mb-8 max-md:mb-5"><span className="skeleton block h-10 w-36 rounded-chip bg-wash-2 max-md:h-9" /><span className="skeleton mt-1 block h-5.5 w-52 rounded-chip bg-wash" /></div>
    {Array.from({ length: 2 }, (_, i) => (
      <div key={i} className="grid max-w-[56rem] gap-x-12 gap-y-4 border-t border-line py-8 max-md:py-6 xl:grid-cols-[13rem_minmax(0,1fr)]">
        <span className="skeleton block h-5 w-28 rounded-chip bg-wash-2" />
        <div className="grid max-w-[40rem] gap-7">{Array.from({ length: 4 }, (_, n) => <span key={n} className="skeleton block h-5 rounded-chip bg-wash" />)}</div>
      </div>
    ))}
  </div>
);
