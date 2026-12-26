"use client";

import { ArrowLeft, Maximize2, Redo2, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ApiError, messageFor } from "@/lib/client/api";
import { store, useBundle, useClock24 } from "@/lib/client/app";
import { useToday } from "@/lib/client/clock";
import { curly, plural } from "@/lib/client/format";
import {
  addSubject, applyWeek, clear, countClasses, flaggedKeys, fromTimetable, hasClasses, move, nextFlag, placeOf, put, subjectOf, type Key,
} from "@/lib/client/import/editor";
import type { Slot } from "@/lib/client/import/keep";
import { cycleAt } from "@/lib/client/week";
import type { BellSchedule, Week } from "@/lib/timetable/types";
import { useHotkeys } from "../app/hotkeys";
import { Button } from "../ui/Button";
import { Segmented } from "../ui/Choices";
import { confirm } from "../ui/Confirm";
import { cx } from "../ui/cx";
import { IconButton } from "../ui/IconButton";
import { Sheet, useLast } from "../ui/Modal";
import { Notice } from "../ui/Page";
import { toast } from "../ui/Toast";
import { TOUCH_ONLY, useMedia } from "../ui/useMedia";
import { Bar } from "./Bar";
import { ClassPanel, timeOf, titleOf } from "./ClassPanel";
import { EditGrid, EditPager, focusSlot, type GridProps } from "./EditGrid";
import { nextEmpty, slotsFor } from "./grid";
import { PictureDialog, Whole, type Shown } from "./PictureView";
import { SubjectPanel } from "./SubjectPanel";
import { SubjectBench, SubjectList, SubjectTray } from "./Subjects";
import { useWeekDraft, type Work } from "./useWeekDraft";

/** What's open beside the week. One thing at a time. */
type Open = { kind: "class"; key: Key; typed: string; /** Got to by going from one doubt to the next. */ stepping?: boolean } | { kind: "subject"; id: string } | { kind: "subjects" } | null;

type Props = {
  slot: Slot;
  work: Work;
  /** Picked up from where it was left. */
  restored: boolean;
  schedule: BellSchedule;
  picture: Shown | null;
  /** The dots are still on their way. */
  landing: boolean;
  onClose: () => void;
  onSaved: (letter: Week) => void;
  onAnotherPicture: () => void;
};

const TITLES: Record<Work["origin"], string> = { picture: "Check your week", hand: "Fill in your week", copy: "Fill in your week", edit: "Edit your week" };

export const Editor = ({ slot, work, restored, schedule, picture, landing, onClose, onSaved, onAnotherPicture }: Props) => {
  const { timetable, school, user } = useBundle();
  const clock24 = useClock24();
  const today = useToday();
  const small = useMedia("(width < 48em)");
  const docked = useMedia("(width >= 68.75em)");
  const touch = useMedia(TOUCH_ONLY);
  const draft = useWeekDraft(slot, work, restored);
  const { week, change, letter, letterNote, notices } = draft;

  const byHand = work.origin === "hand" || work.origin === "copy";
  const saved = useMemo(() => (timetable?.schoolYear === work.schoolYear && timetable.yearGroup === work.yearGroup ? timetable : null), [timetable, work]);
  const replaces = slot === "new" && hasClasses(saved, letter, schedule);

  const [open, setOpen] = useState<Open>(null);
  const [brush, setBrush] = useState<string | null>(null);
  const [moving, setMoving] = useState<Key | null>(null);
  /** The subject in hand was made a moment ago, so its teacher is the next thing to type. */
  const [fresh, setFresh] = useState(false);
  const [weekday, setWeekday] = useState(1);
  const [optional, setOptional] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const slots = useMemo(() => slotsFor(schedule, week, optional), [schedule, week, optional]);
  const hasOptional = schedule.slots.some((s) => s.optional);
  const flagged = useMemo(() => flaggedKeys(week, schedule), [week, schedule]);
  const inHand = subjectOf(week, brush);
  const count = countClasses(week);

  // ---- Getting around
  const show = useCallback((next: Open) => {
    setOpen(next);
    if (next?.kind === "class") setWeekday(placeOf(next.key).weekday);
  }, []);
  const check = () => {
    const key = nextFlag(week, schedule, open?.kind === "class" ? open.key : null);
    setBrush(null);
    show(key ? { kind: "class", key, typed: "", stepping: true } : null);
  };
  /** Where the keyboard goes once what's just changed is on screen. Straight away, so the next key pressed isn't lost. */
  const focusNext = useRef<Key | null>(null);
  useLayoutEffect(() => {
    if (!focusNext.current) return;
    focusSlot(root.current, focusNext.current);
    focusNext.current = null;
  });
  const close = useCallback(() => {
    if (open?.kind === "class") focusNext.current = open.key;
    setOpen(null);
  }, [open]);
  const putDown = () => { setBrush(null); setMoving(null); };

  // ---- Changing things
  const pick = (key: Key) => {
    setMoving(null);
    if (open?.kind === "class" && open.key === key && docked) return close();
    show({ kind: "class", key, typed: "" });
  };
  const paint: GridProps["onPaint"] = (key, mode, stroke) => {
    if (!brush) return;
    change((w) => (mode === "fill" ? put(w, key, brush) : clear(w, key)), stroke);
  };
  const doMove = (from: Key, to: Key) => {
    const both = Boolean(week.cells[to]);
    change((w) => move(w, from, to));
    setMoving(null);
    if (open?.kind === "class") show({ kind: "class", key: to, typed: "" });
    toast(both ? "Swapped" : "Moved", { action: { label: "Undo", run: draft.undo } });
  };
  const empty = (key: Key) => {
    if (!week.cells[key]) return;
    change((w) => clear(w, key));
    if (open?.kind === "class" && open.key === key) setOpen(null);
  };
  const newSubject = (name: string) => {
    const added = addSubject(week, name, saved?.subjects, work.yearGroup);
    if (!added) return;
    const existed = added.week === week;
    if (!existed) change(() => added.week);
    if (byHand) setBrush(added.id);
    setFresh(!existed);
    // Beside the week, its teacher and room open up in the list. On a phone they need a sheet.
    show(!byHand || (!docked && !existed) ? { kind: "subject", id: added.id } : null);
  };
  const chooseSubject = (id: string) => {
    if (!byHand) return show({ kind: "subject", id });
    // By hand, choosing a subject picks it up, and choosing it again puts it down.
    setFresh(false);
    setMoving(null);
    setOpen(null);
    setBrush(brush === id ? null : id);
  };

  // ---- Saving
  const save = async () => {
    setProblem(null);
    if (flagged.length && !draft.asked) {
      draft.setAsked();
      const anyway = await confirm({
        title: `${plural(flagged.length, "class", "classes")} still to check`,
        body: "You can save now and fix anything that’s wrong later, in Settings.",
        action: "Save anyway", cancel: flagged.length === 1 ? "Check it" : "Check them",
      });
      if (!anyway) return check();
    }
    if (!count && !(await confirm({ title: `Remove week ${letter}?`, body: "There’s nothing left in it, so saving takes it out of your timetable.", action: `Remove week ${letter}`, danger: true }))) return;
    setSaving(true);
    const { bundle } = store.get();
    try {
      await store.saveTimetable(applyWeek(bundle?.timetable ?? null, letter, week, schedule, { yearGroup: work.yearGroup, schoolYear: work.schoolYear }, { replacing: work.origin === "picture" }));
      draft.finish();
      onSaved(letter);
    } catch (error) {
      setProblem(error instanceof ApiError && error.code === "offline" ? "That didn’t save, because there’s no connection. Everything here is kept, so try again when you’re back online." : `That didn’t save. ${curly(messageFor(error))}`);
      setSaving(false);
    }
  };

  const leave = async () => {
    if (!draft.wouldBeLost() || (await confirm({ title: "Leave without saving?", body: "This browser won’t keep what you’ve done here, so it would be lost.", action: "Leave", danger: true, cancel: "Stay" }))) onClose();
  };

  // ---- Keys
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(event.target.tagName) && (event.target as HTMLInputElement).type === "text";
      if (!(event.metaKey || event.ctrlKey) || event.altKey || typing || document.querySelector("dialog.modal--dialog[open]")) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) draft.redo();
      else draft.undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [draft]);
  useHotkeys({ Escape: () => { if (brush || moving) putDown(); else if (open) close(); } });

  // A subject that's gone (undone, removed or joined to another) can't still be in hand or open.
  if (brush && !inHand) setBrush(null);
  if (open?.kind === "subject" && !subjectOf(week, open.id)) setOpen(null);

  const cycle = useMemo(() => cycleAt({ school, timetable, yearGroup: user.yearGroup ?? 0, flipWeeks: user.prefs.flipWeeks }, today), [school, timetable, user, today]);
  const whichIsNow = cycle[0].when.startsWith("This week") ? `This week is week ${cycle[0].week}.` : cycle[0].monday ? `Week ${cycle[0].week} is next, ${cycle[0].when.replace(/^Next week, |^From /, "from ")}.` : "";

  // ---- The parts
  const grid: GridProps = { week, slots, clock24, selected: open?.kind === "class" ? open.key : null, brush: inHand, moving, landing, onPick: pick, onPaint: paint, onMove: doMove, onClear: empty, onType: (key, typed) => { setBrush(null); show({ kind: "class", key, typed }); } };
  const opened = open?.kind === "class" ? open : null;
  const openSubject = open?.kind === "subject" ? subjectOf(week, open.id) : null;
  const box = opened ? (work.boxes?.[opened.key] ?? null) : null;

  const classPanel = opened && (
    <ClassPanel
      key={opened.key} week={week} slotKey={opened.key} change={change} known={saved?.subjects ?? []} picture={picture} box={box} left={flagged.length} typed={opened.typed} stepping={opened.stepping ?? false}
      onOpenPicture={() => setViewing(true)}
      onNext={() => { const key = nextFlag(week.flags.some((f) => f.key === opened.key) ? { ...week, flags: week.flags.filter((f) => f.key !== opened.key) } : week, schedule, opened.key); if (key) show({ kind: "class", key, typed: "", stepping: true }); else close(); }}
      onDone={close}
      onFilled={() => {
        // Typing down the day: the next empty period is ready for the next subject.
        if (!opened.typed) return;
        const next = nextEmpty(opened.key, slots, week);
        focusNext.current = next ?? opened.key;
        setOpen(null);
        if (next) setWeekday(placeOf(next).weekday);
      }}
      onMove={() => { setMoving(opened.key); focusNext.current = opened.key; if (!docked) setOpen(null); }}
    />
  );
  const subjectPanel = openSubject && (
    <SubjectPanel
      key={openSubject.id} week={week} subject={openSubject} change={change} saved={saved?.subjects ?? []} placing={brush === openSubject.id} fresh={fresh && brush === openSubject.id}
      onRenamed={(id) => { if (brush === openSubject.id) setBrush(id); setOpen({ kind: "subject", id }); }}
      onPlace={() => { setBrush(openSubject.id); if (!docked) setOpen(null); }}
      onRemoved={() => { putDown(); setOpen(null); }}
    />
  );

  // What a sheet says while it's still sliding away.
  const lastOpened = useLast(opened);
  const openedTitle = lastOpened ? titleOf(lastOpened.key, schedule) : "";
  const openedTime = lastOpened ? timeOf(lastOpened.key, schedule, clock24) : "";
  const subjectTitle = useLast(openSubject?.name) ?? "";
  const after = opened && nextEmpty(opened.key, slots, week);

  const saveButton = <Button variant="primary" busy={saving} disabled={!count && slot === "new"} onClick={() => void save()}>Save week {letter}</Button>;
  const letterPicker = slot === "new" && (
    <Segmented label="Which week is this?" value={letter} onChange={draft.setLetter} className="w-26 shrink-0" options={(["A", "B"] as const).map((w) => ({ value: w, label: w, name: `Week ${w}` }))} />
  );
  const history = (
    <div className="flex shrink-0">
      <IconButton label="Undo" keys="Ctrl Z" disabled={!draft.canUndo} onClick={draft.undo}><Undo2 size={18} /></IconButton>
      <IconButton label="Redo" disabled={!draft.canRedo} onClick={draft.redo} className="max-md:hidden"><Redo2 size={18} /></IconButton>
    </div>
  );
  const detail = slot !== "new" ? "Nothing changes until you save" : replaces && !saving ? `Takes the place of the week ${letter} you have` : byHand ? `Week ${letter}, ${plural(count, "class", "classes")} so far` : `${plural(count, "class", "classes")} found. Nothing’s saved yet.`;

  // On a phone the picture and the subjects are a press away. Beside the week there's room for them.
  useLayoutEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, []);

  return (
    <div ref={root} className={cx("edit", docked && "edit--docked")} data-unsaved={draft.started ? "" : undefined}>
      <Bar title={slot === "new" ? TITLES[work.origin] : `Edit week ${letter}`} detail={detail} onClose={() => void leave()}>
        <div className="edit__letter">{letterPicker && <><span className="text-small text-fg-2">Week</span>{letterPicker}</>}</div>
        {history}
        <span className="max-md:hidden">{saveButton}</span>
      </Bar>

      <div className="edit__body">
        <div className="edit__main">
          {(problem || letterNote || notices.length > 0 || (restored && slot !== "new" && !draft.canUndo)) && (
            <div className="mb-5 grid max-w-[46rem] gap-3">
              {problem && <div role="alert"><Notice tone="danger" action={<Button size="sm" onClick={() => void save()}>Try again</Button>}>{problem}</Notice></div>}
              {letterNote && (
                <Notice tone="warn" action={(["A", "B"] as const).map((w) => <button key={w} type="button" onClick={() => draft.setLetter(w)} className="answer press">Week {w}</button>)}>
                  {curly(letterNote)} {whichIsNow}
                </Notice>
              )}
              {notices.length > 0 && (
                <Notice tone="warn" action={<Button size="sm" onClick={draft.dismissNotices}>Got it</Button>}>
                  {notices.length === 1 ? curly(notices[0]) : <span className="grid gap-1.5">{notices.map((message) => <span key={message}>{curly(message)}</span>)}</span>}
                </Notice>
              )}
              {restored && slot !== "new" && !draft.canUndo && (
                <Notice action={<Button size="sm" onClick={() => draft.reset(fromTimetable(saved, letter, schedule))}>Go back to what’s saved</Button>}>These are changes you made earlier and didn’t save.</Notice>
              )}
            </div>
          )}
          {small && letterPicker && !letterNote && <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><span className="font-medium">Which week is this?</span>{letterPicker}</div>}
          {small ? <EditPager {...grid} weekday={weekday} onWeekday={setWeekday} /> : <EditGrid {...grid} />}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 md:pl-17">
            {hasOptional && <Button size="sm" variant="ghost" className="-ml-3" onClick={() => setOptional((o) => !o)}>{optional ? "Hide periods 0 and 6 if they’re empty" : "Class before or after school?"}</Button>}
            {byHand && !touch && <p className="ml-auto text-small text-fg-3">Quicker with keys: arrows to move, then type a subject and press Enter</p>}
            {small && picture && <Button size="sm" variant="ghost" onClick={() => setViewing(true)}>See your picture</Button>}
            {small && !byHand && <Button size="sm" variant="ghost" onClick={() => setOpen({ kind: "subjects" })}>Names and colours</Button>}
          </div>
        </div>

        {docked && (
          <aside
            className="edit__side" aria-label="Details"
            onKeyDown={(event) => { if (event.key === "Escape" && !event.defaultPrevented && open) { event.preventDefault(); close(); } }}
          >
            {opened ? (
              <section>
                <SideHead title={titleOf(opened.key, schedule)} detail={timeOf(opened.key, schedule, clock24)} onClose={close} />
                {moving === opened.key ? <Moving onCancel={() => setMoving(null)} /> : classPanel}
              </section>
            ) : openSubject ? (
              <section>
                <SideHead title={openSubject.name} back onClose={() => setOpen(null)} />
                {subjectPanel}
              </section>
            ) : (
              <div className="grid gap-8">
                {picture && (
                  <section className="grid gap-2.5">
                    <button type="button" onClick={() => setViewing(true)} aria-label="Open your picture" className="crop-button">
                      <Whole picture={picture} />
                      <span aria-hidden className="crop-button__hint"><Maximize2 size={14} /></span>
                    </button>
                    <button type="button" onClick={onAnotherPicture} className="hit justify-self-start text-small font-medium text-fg-2 underline-offset-4 hover:text-fg hover:underline">Use a different picture</button>
                  </section>
                )}
                {flagged.length > 0 && (
                  <section className="grid justify-items-start gap-3">
                    <div>
                      <h2 className="text-lead font-semibold">{flagged.length} to check</h2>
                      <p className="mt-0.5 text-small text-pretty text-fg-2">{flagged.length === 1 ? "It has" : "They have"} a dot in the corner. The rest read clearly.</p>
                    </div>
                    <Button onClick={check}>{flagged.length === 1 ? "Check it" : "Check them"}</Button>
                  </section>
                )}
                {byHand
                  ? <SubjectBench week={week} brush={brush} fresh={fresh} change={change} onAdd={newSubject} onChoose={chooseSubject} onOpen={(id) => show({ kind: "subject", id })} />
                  : <SubjectList week={week} onChoose={chooseSubject} />}
              </div>
            )}
          </aside>
        )}
      </div>

      {!docked && (
        <>
          <Sheet
            open={Boolean(opened)} onClose={close} title={openedTitle} description={openedTime}
            footer={!lastOpened?.stepping && <>{byHand && after && <Button onClick={() => show({ kind: "class", key: after, typed: "" })}>Next empty period</Button>}<Button variant="primary" onClick={close}>Done</Button></>}
          >{classPanel}</Sheet>
          <Sheet open={Boolean(openSubject)} onClose={() => setOpen(null)} title={subjectTitle} footer={<Button variant="primary" onClick={() => setOpen(null)}>{byHand && brush === openSubject?.id ? "Put it in the week" : "Done"}</Button>}>{subjectPanel}</Sheet>
          <Sheet open={open?.kind === "subjects"} onClose={() => setOpen(null)} title="Subjects" description="What you change here changes in every class."><SubjectList bare week={week} onChoose={(id) => setOpen({ kind: "subject", id })} /></Sheet>
        </>
      )}
      {picture && <PictureDialog picture={picture} box={box} open={viewing} onClose={() => setViewing(false)} />}

      {!docked && (
        <div className="edit__foot">
          {byHand && !moving && <SubjectTray week={week} brush={brush} onAdd={newSubject} onChoose={chooseSubject} />}
          {(moving || inHand) && (
            <div data-subject={inHand?.colour} className="edit__hand">
              <span className="min-w-0 flex-1 truncate">{moving ? "Choose where it goes" : <>Press each period for <b className="font-semibold">{inHand!.name}</b></>}</span>
              {inHand && <Button size="sm" variant="ghost" onClick={() => setOpen({ kind: "subject", id: inHand.id })}>Details</Button>}
              <IconButton label={moving ? "Stop moving" : "Put it down"} size="sm" onClick={putDown}><X size={16} /></IconButton>
            </div>
          )}
          {!moving && !inHand && <div className="edit__actions edit__actions--phone">
            {flagged.length > 0 && <Button onClick={check} className="flex-1"><span aria-hidden className="size-2 rounded-full bg-warn" />{flagged.length} to check</Button>}
            <span className="flex flex-1 [&>*]:flex-1">{saveButton}</span>
          </div>}
          {!byHand && flagged.length > 0 && <div className="edit__actions edit__actions--tablet"><Button onClick={check}><span aria-hidden className="size-2 rounded-full bg-warn" />{flagged.length} to check</Button></div>}
        </div>
      )}
    </div>
  );
};

const SideHead = ({ title, detail, back, onClose }: { title: string; detail?: string; back?: boolean; onClose: () => void }) => (
  <header className="mb-5 flex items-start gap-2">
    {back && <IconButton label="Back to all subjects" size="sm" onClick={onClose} className="-ml-2 -mt-0.5"><ArrowLeft size={17} /></IconButton>}
    <div className="min-w-0 flex-1">
      <h2 className="text-lead font-semibold break-words">{title}</h2>
      {detail && <p className="mt-0.5 text-small text-pretty text-fg-2 tabular-nums">{detail}</p>}
    </div>
    {!back && <IconButton label="Close" size="sm" onClick={onClose} className="-mr-2 -mt-0.5"><X size={17} /></IconButton>}
  </header>
);

const Moving = ({ onCancel }: { onCancel: () => void }) => (
  <div className="grid justify-items-start gap-4">
    <p className="text-pretty text-fg-2">Press the period it should be in. If there’s a class there already, they’ll change places.</p>
    <Button onClick={onCancel}>Leave it where it is</Button>
  </div>
);
