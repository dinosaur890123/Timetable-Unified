"use client";

import { useState, type ReactNode } from "react";
import type { AdminUser } from "@/lib/api/contract";
import { api } from "@/lib/client/api";
import { useClock24, useUser } from "@/lib/client/app";
import { asApiError, noteRefusal, overview } from "@/lib/client/admin/data";
import { ago } from "@/lib/client/admin/words";
import { nowMs } from "@/lib/client/clock";
import { mediumDate } from "@/lib/client/format";
import { sydneyTime } from "@/lib/timetable/time";
import { Button } from "../ui/Button";
import { confirm } from "../ui/Confirm";
import { Field, Input } from "../ui/Field";
import { Dialog, Sheet, useLast } from "../ui/Modal";
import { Notice, Row } from "../ui/Page";
import { toast } from "../ui/Toast";

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-6 border-b border-line py-2.5">
    <dt className="shrink-0 text-fg-2">{label}</dt>
    <dd className="min-w-0 text-right tabular-nums">{children}</dd>
  </div>
);

const DeleteDialog = ({ user, open, onClose, onDone }: { user: AdminUser; open: boolean; onClose: () => void; onDone: () => void }) => {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sure = typed.trim().toLowerCase() === "delete";
  const go = async () => {
    if (!sure || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.admin.deleteUser(user.id);
      void overview.refresh();
      onDone();
      toast(`${user.name || "The account"} is deleted`);
    } catch (failure) {
      noteRefusal(failure);
      setError(asApiError(failure).message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open} onClose={onClose} title={`Delete ${user.name || "this account"}?`} description={user.email}
      footer={<><Button onClick={onClose}>Keep it</Button><Button variant="danger" disabled={!sure} busy={busy} onClick={() => void go()}>Delete account</Button></>}
    >
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <p className="text-pretty text-fg-2">Their timetable, tasks and feedback go straight away, and can’t be brought back. If you only want to stop them using Synchron, turn the account off instead.</p>
        <Field label="Type “delete” to confirm" error={error}><Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} data-autofocus /></Field>
      </form>
    </Dialog>
  );
};

const Actions = ({ user, onChange, onRemove }: { user: AdminUser; onChange: (user: AdminUser) => void; onRemove: (id: string) => void }) => {
  const [busy, setBusy] = useState<"role" | "off" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const first = user.name.split(" ")[0] || "They";
  const admin = user.role === "admin";

  const patch = async (which: "role" | "off", change: { role?: AdminUser["role"]; disabled?: boolean }, said: string) => {
    setBusy(which);
    try {
      onChange((await api.admin.patchUser(user.id, change)).user);
      toast(said);
    } catch (failure) {
      noteRefusal(failure);
      toast(asApiError(failure).message, { tone: "danger" });
    }
    setBusy(null);
  };
  const setRole = async () => {
    const yes = await confirm(
      admin
        ? { title: `Take admin away from ${user.name}?`, body: "They keep their account and timetable, and lose these pages straight away.", action: "Take it away", danger: true }
        : { title: `Make ${user.name} an admin?`, body: "They’ll see everyone’s name and email address, and can change the bells for the whole school. Only do this for someone you trust with that.", action: "Make admin" },
    );
    if (yes) await patch("role", { role: admin ? "student" : "admin" }, admin ? `${first} isn’t an admin now` : `${first} is an admin now`);
  };
  const setOff = async () => {
    if (user.disabled) return patch("off", { disabled: false }, `${first} can sign in again`);
    const yes = await confirm({ title: `Turn off ${user.name || "this account"}?`, body: "They’re signed out everywhere now and can’t sign back in. Nothing of theirs is deleted, and you can turn it back on.", action: "Turn off", danger: true });
    if (yes) await patch("off", { disabled: true }, `${first} is signed out and can’t get back in`);
  };

  return (
    <div className="mt-6">
      <Row label="Admin" hint={admin ? "Can see and change everything here." : user.emailVerified ? "They could see and change everything here." : "Not until they’ve confirmed their email address."}>
        <Button size="sm" disabled={!admin && !user.emailVerified} busy={busy === "role"} onClick={() => void setRole()}>{admin ? "Take away" : "Make admin"}</Button>
      </Row>
      <Row label={user.disabled ? "Account turned off" : "Turn off the account"} hint={user.disabled ? "They can’t sign in. Their timetable and tasks are still here." : "Signs them out and keeps them out. Nothing is deleted."}>
        <Button size="sm" busy={busy === "off"} onClick={() => void setOff()}>{user.disabled ? "Turn back on" : "Turn off"}</Button>
      </Row>
      <Row label="Delete the account" hint="And everything in it, for good.">
        <Button size="sm" variant="danger" onClick={() => setDeleting(true)}>Delete</Button>
      </Row>
      <DeleteDialog key={String(deleting)} user={user} open={deleting} onClose={() => setDeleting(false)} onDone={() => { setDeleting(false); onRemove(user.id); }} />
    </div>
  );
};

/** One person, and what can be done for or about them. */
export const PersonSheet = ({ user: open, onClose, onChange, onRemove }: { user: AdminUser | null; onClose: () => void; onChange: (user: AdminUser) => void; onRemove: (id: string) => void }) => {
  const user = useLast(open);
  const me = useUser();
  const clock24 = useClock24();
  if (!user) return null;
  const day = (iso: string) => mediumDate(sydneyTime(new Date(iso)).date);
  const mine = user.id === me.id;
  return (
    <Sheet open={open !== null} onClose={onClose} title={user.name || "No name yet"} description={mine ? user.email : <a href={`mailto:${user.email}`} className="font-medium text-accent-ink underline-offset-4 [overflow-wrap:anywhere] hover:underline"><span className="sr-only">Email </span>{user.email}</a>}>
      <dl className="border-t border-line">
        <Fact label="Year">{user.yearGroup ?? "Not chosen yet"}</Fact>
        <Fact label="Timetable">{user.hasTimetable ? "Added" : "Not added yet"}</Fact>
        <Fact label="Imports this month">{user.importsThisMonth}</Fact>
        <Fact label="Last here">{user.lastActiveAt ? ago(user.lastActiveAt, nowMs(), clock24) : "Never"}</Fact>
        <Fact label="Joined">{day(user.createdAt)}</Fact>
        {!user.emailVerified && <Fact label="Email address">Not confirmed</Fact>}
      </dl>
      {!user.emailVerified && <Notice tone="warn" className="mt-5">They haven’t opened the link in their email, so they can’t sign in. It may be in their junk. They can get another from the sign-in page.</Notice>}
      {mine ? (
        <Notice className="mt-6" action={<Button size="sm" href="/settings">Your settings</Button>}>This is you, so there’s nothing to change here. Another admin can, and you can delete your own account in Settings.</Notice>
      ) : user.owner ? (
        <Notice className="mt-6">{user.name} is an owner, so nobody can change their account from here. Owners are the addresses in ADMIN_EMAILS, in the project’s settings on Vercel.</Notice>
      ) : (
        <Actions key={user.id} user={user} onChange={onChange} onRemove={onRemove} />
      )}
    </Sheet>
  );
};
