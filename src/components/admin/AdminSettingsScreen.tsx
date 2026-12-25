"use client";

import { useState } from "react";
import type { AdminSettings } from "@/lib/api/contract";
import { api } from "@/lib/client/api";
import { store } from "@/lib/client/app";
import { asApiError, audit, imports, noteRefusal, overview, settings, useResource } from "@/lib/client/admin/data";
import { figuresFor } from "@/lib/client/admin/imports";
import { dollars } from "@/lib/client/admin/words";
import { plural } from "@/lib/client/format";
import { Button } from "../ui/Button";
import { Switch } from "../ui/Choices";
import { confirm } from "../ui/Confirm";
import { Input } from "../ui/Field";
import { PageHeader, Row, Section, Skeleton } from "../ui/Page";
import { toast } from "../ui/Toast";
import { Loaded } from "./Loaded";

/** Changes one thing. The rest is read again first, so another admin's change a minute ago isn't put back. */
const save = async (patch: Partial<AdminSettings>, said: string): Promise<boolean> => {
  const before = settings.get().data;
  settings.put((now) => ({ ...now, ...patch }));
  try {
    const { settings: latest } = await api.admin.settings();
    const { settings: saved } = await api.admin.putSettings({ ...latest, ...patch });
    settings.put(() => saved);
    void overview.refresh();
    void audit.refresh();
    void store.refresh();
    toast(said);
    return true;
  } catch (failure) {
    if (before) settings.put(() => before);
    noteRefusal(failure);
    toast(asApiError(failure).message, { tone: "danger" });
    return false;
  }
};

/** A number that waits for Save, because half of one means something else. */
const Limit = ({ id, value, show, read, unit, before, onSave }: {
  id: string; value: number; show: (value: number) => string; /** Null when it isn't a number we can use. */ read: (text: string) => number | null; unit?: string; before?: string; onSave: (value: number) => Promise<boolean>;
}) => {
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const text = typed ?? show(value);
  const next = read(text);
  const changed = typed !== null && next !== value;
  const submit = async () => {
    if (!changed || next === null || busy) return;
    setBusy(true);
    if (await onSave(next)) setTyped(null);
    setBusy(false);
  };
  return (
    <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {changed && <Button type="submit" size="sm" variant="primary" disabled={next === null} busy={busy}>Save</Button>}
      {before && <span className="text-fg-2">{before}</span>}
      <Input id={id} inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setTyped(e.target.value)} onBlur={() => { if (!changed) setTyped(null); }} aria-invalid={next === null ? true : undefined} className="w-20 text-right tabular-nums" />
      {unit && <span className="text-fg-2">{unit}</span>}
    </form>
  );
};

const Contents = () => {
  const { data } = useResource(settings);
  const { data: numbers } = useResource(overview);
  const { data: runs } = useResource(imports);
  if (!data || !numbers || !runs) return null;
  const each = figuresFor(runs).costCents || 0.4;
  const about = Math.floor(data.monthlyCapCents / each);
  const rounded = about >= 100 ? Math.round(about / 50) * 50 : about;

  const setSignups = async (on: boolean) => {
    if (!on && !(await confirm({ title: "Close sign-ups?", body: "Nobody new can make an account until you open them again. Everyone who already has one carries on as usual.", action: "Close sign-ups", danger: true }))) return;
    await save({ signupsEnabled: on }, on ? "Sign-ups are open" : "Sign-ups are closed");
  };
  const setImports = async (on: boolean) => {
    if (!on && !(await confirm({ title: "Turn off importing?", body: "Students won’t be able to send a screenshot, and will have to type their classes in. Timetables they already have aren’t touched.", action: "Turn it off", danger: true }))) return;
    await save({ importsEnabled: on }, on ? "Importing is on" : "Importing is off");
  };

  return (
    <div className="max-w-[56rem]">
      <Section title="Joining">
        <Row label="Sign-ups" hint={data.signupsEnabled ? "Open. Anyone in a year with bells can make an account." : "Closed. People with an account can still sign in."}>
          <Switch label="Sign-ups" checked={data.signupsEnabled} onChange={(on) => void setSignups(on)} />
        </Row>
        <Row label="Admins" hint="Who can see these pages. You can make someone an admin from their name in People."><Button size="sm" href="/admin/people?show=admins">See who</Button></Row>
      </Section>
      <Section title="Importing" description="Reading a screenshot costs a little each time, paid to OpenAI.">
        <Row label="Importing" hint={!numbers.working.importing ? "It isn’t set up yet: it needs an OpenAI key in Vercel." : data.importsEnabled ? "On. Students can add their timetable from a screenshot." : "Off. Students type their classes in."}>
          <Switch label="Importing" checked={data.importsEnabled} onChange={(on) => void setImports(on)} />
        </Row>
        <Row label="Imports a day, each" htmlFor="limit-day" hint={data.importsPerDay ? "One for each week is enough for most people. The rest are for screenshots that don’t read well." : "None, which is the same as turning it off."}>
          <Limit
            id="limit-day" value={data.importsPerDay} show={String} read={(t) => (/^\d{1,2}$/.test(t.trim()) && Number(t) <= 50 ? Number(t) : null)}
            onSave={(importsPerDay) => save({ importsPerDay }, `Everyone gets ${plural(importsPerDay, "import")} a day`)}
          />
        </Row>
        <Row label="The most to spend in a month" htmlFor="limit-month" hint={`${data.monthlyCapCents ? `About ${rounded.toLocaleString("en-AU")} ${rounded === 1 ? "screenshot" : "screenshots"}.` : "Nothing, so nobody can import."} Importing stops for everyone when it’s reached. ${dollars(numbers.imports.spendCents)} is spent so far this month.`}>
          <Limit
            id="limit-month" value={data.monthlyCapCents} before="US$" show={(c) => (c / 100).toFixed(2)}
            read={(t) => { const n = Number(t.replace(/^\s*(US)?\$/i, "")); return /\d/.test(t) && n >= 0 && n <= 1000 ? Math.round(n * 100) : null; }}
            onSave={(monthlyCapCents) => save({ monthlyCapCents }, `Importing stops at ${dollars(monthlyCapCents)} a month`)}
          />
        </Row>
      </Section>
    </div>
  );
};

/** The few switches that affect everybody. */
export const AdminSettingsScreen = () => {
  const parts = [useResource(settings), useResource(overview), useResource(imports)];
  return (
    <>
      <PageHeader className="mb-8 max-md:mb-5" title="Settings" subtitle="For everyone, and they take effect straight away" />
      <Loaded parts={parts} retry={() => void Promise.all([settings.refresh(), overview.refresh(), imports.refresh()])} skeleton={<div className="grid max-w-[56rem] gap-10"><Skeleton className="h-36" /><Skeleton className="h-52" /></div>}>
        <Contents />
      </Loaded>
    </>
  );
};
