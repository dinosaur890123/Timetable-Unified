"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { messageFor } from "@/lib/client/api";
import { catchUp, discardDraft, saveDraft, useSchoolDraft, type Clash, type SchoolDraft } from "@/lib/client/admin/draft";
import { effects } from "@/lib/client/admin/school";
import { audit, overview } from "@/lib/client/admin/data";
import { schoolNow } from "@/lib/client/clock";
import { plural } from "@/lib/client/format";
import type { Change } from "@/lib/timetable/changes";
import { Button } from "../ui/Button";
import { confirm } from "../ui/Confirm";
import { Dialog } from "../ui/Modal";
import { Notice } from "../ui/Page";
import { toast } from "../ui/Toast";

/** Opens the summary from anywhere on these pages. */
let reviewing = false;
const listeners = new Set<() => void>();
export const reviewChanges = (open = true) => {
  reviewing = open;
  listeners.forEach((tell) => tell());
};
const useReviewing = () => useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => reviewing, () => false);

export const REACHES = "Students get it the next time they open Synchron, or within half an hour if it’s already open.";

const Changes = ({ changes }: { changes: Change[] }) => (
  <ul className="grid gap-3.5">
    {changes.map(({ about, lines }, i) => (
      <li key={i}>
        <p className="font-medium">{about}</p>
        <ul className="mt-0.5 grid gap-0.5 text-pretty text-fg-2">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
      </li>
    ))}
  </ul>
);

const and = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0]);

const Review = ({ value, clash, onClash, open }: { value: SchoolDraft; clash: Clash | null; onClash: (clash: Clash | null) => void; open: boolean }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => { if (!busy) { reviewChanges(false); onClash(null); setError(null); } };
  const matters = value.dirty && !value.problems.length ? effects(value.saved, value.school, value.usage, schoolNow()) : [];
  const serious = matters.some((m) => m.tone === "danger");

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await saveDraft();
      if (!result.ok) {
        onClash(result.clash);
        setBusy(false);
        return;
      }
      reviewChanges(false);
      onClash(null);
      void overview.refresh();
      void audit.refresh();
      toast("Saved for everyone", {
        lasts: 12_000,
        action: { label: "Undo", run: () => void result.undo().then(() => toast("Put back how it was"), (failure) => toast(messageFor(failure), { tone: "danger" })) },
      });
    } catch (failure) {
      setError(messageFor(failure));
    }
    setBusy(false);
  };

  return (
    <Dialog
      open={open} onClose={close} width="33rem" title={clash ? "Someone else saved first" : "Save these changes?"}
      description={clash ? "Nothing of yours is lost. Have another look, then save." : REACHES}
      footer={
        <>
          <Button onClick={close}>Keep editing</Button>
          <Button variant={serious ? "danger" : "primary"} busy={busy} disabled={!value.changes.length} onClick={() => void save()}>{serious ? "Save anyway" : "Save for everyone"}</Button>
        </>
      }
    >
      {clash && (
        <div className="mb-6 border-b border-line pb-6">
          <h3 className="mb-2 text-small font-medium text-fg-3">What they changed</h3>
          <Changes changes={clash.changes} />
          {clash.clashes.length > 0 && <Notice tone="warn" className="mt-4">You both changed {and(clash.clashes)}. Yours will replace theirs, so check {clash.clashes.length === 1 ? "it" : "them"} before you save.</Notice>}
        </div>
      )}
      {clash && value.dirty && <h3 className="mb-2 text-small font-medium text-fg-3">What you changed</h3>}
      {clash && !value.dirty && <p className="text-fg-2">They made the same changes as you, so there’s nothing left to save.</p>}
      {matters.length > 0 && <div className="mb-5 grid gap-2.5">{matters.map((m) => <Notice key={m.message} tone={m.tone}>{m.message}</Notice>)}</div>}
      <Changes changes={value.changes} />
      {error && <p role="alert" className="mt-5 text-danger">{error}</p>}
    </Dialog>
  );
};

/** Appears once something's changed: how much, whether it can be saved yet, and the way to do it. */
export const SaveBar = () => {
  const { value } = useSchoolDraft();
  const open = useReviewing();
  const [clash, setClash] = useState<Clash | null>(null);
  const [catching, setCatching] = useState(false);
  const router = useRouter();
  if (!value) return null;
  const { dirty, problems, changes, behind } = value;

  const discard = async () => {
    const yes = await confirm({ title: "Discard your changes?", body: "Everything goes back to how it was last saved. Students won’t have noticed anything.", action: "Discard", cancel: "Keep editing", danger: true });
    if (yes) discardDraft();
  };
  /** Takes them to the first thing that needs fixing, on this page or the one it's on. */
  const show = () => {
    const box = document.querySelector<HTMLElement>("main [aria-invalid]");
    if (box) {
      box.focus({ preventScroll: true });
      box.scrollIntoView({ block: "center" });
      return;
    }
    const { where } = problems[0];
    if ("schedule" in where) router.push(`/admin/bells/${where.schedule}`);
  };
  const bringIn = async () => {
    setCatching(true);
    try {
      const found = await catchUp();
      if (found) {
        setClash(found);
        reviewChanges();
      }
    } catch (failure) {
      toast(messageFor(failure), { tone: "danger" });
    }
    setCatching(false);
  };

  return (
    <>
      {dirty && (
        <div role="region" aria-label="Changes not saved" data-unsaved className="savebar flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-block bg-raised py-2.5 pr-2.5 pl-4 shadow-float">
          <p role="status" className="min-w-0 flex-[1_1_8rem] font-medium text-pretty">
            {behind ? "Someone else has saved changes too" : problems.length ? <span className="text-danger">{problems.length === 1 ? problems[0].message : `${problems.length} things to fix first`}</span> : `${plural(changes.reduce((n, c) => n + c.lines.filter((l) => !l.startsWith("It was")).length, 0), "change")} not saved`}
          </p>
          <div className="flex shrink-0 gap-2">
            <Button variant="ghost" onClick={() => void discard()}>Discard</Button>
            {behind ? (
              <Button variant="primary" busy={catching} onClick={() => void bringIn()}>See them</Button>
            ) : problems.length ? (
              <Button variant="primary" onClick={show}>Show me</Button>
            ) : (
              <Button variant="primary" onClick={() => reviewChanges()}><span>Review<span className="max-sm:hidden"> and save</span></span></Button>
            )}
          </div>
        </div>
      )}
      <Review value={value} clash={clash} onClash={setClash} open={open && (dirty || clash !== null)} />
    </>
  );
};
