"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useBundle, useDayContext } from "@/lib/client/app";
import { useToday } from "@/lib/client/clock";
import { countClasses, fitTo, fromImport, fromTimetable, hasClasses } from "@/lib/client/import/editor";
import { dropDraft, dropPicture, keepDraft, keepPicture, parseDraft, readDraft, readKeptPicture, storedDraft, watchDrafts, type Slot } from "@/lib/client/import/keep";
import { pictureIn, preparePicture, type Picture } from "@/lib/client/import/picture";
import { leaveFor } from "@/lib/client/navigate";
import { cycleAt } from "@/lib/client/week";
import { scheduleFor, schoolYearFor } from "@/lib/timetable/engine";
import type { BellSchedule, Week } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { confirm } from "../ui/Confirm";
import { EmptyState } from "../ui/Page";
import { toast } from "../ui/Toast";
import { Bar } from "./Bar";
import { DoneScreen } from "./DoneScreen";
import { Editor } from "./Editor";
import { slotsFor } from "./grid";
import { holdUrls, urlOf } from "./pictures";
import { ReadingScreen } from "./ReadingScreen";
import { StartScreen } from "./StartScreen";
import { useDots } from "./useDots";
import { useReader } from "./useReader";
import type { Work } from "./useWeekDraft";
import "./import.css";

/**
 * Adding a week, start to finish. The steps are in the address, so Back goes back a step and a refresh stays where it was:
 *
 *   /import                       choose how. ?week=A says which week it's for
 *   /import?step=reading          a picture being read
 *   /import?step=check            checking what was found, or carrying on with it
 *   /import?by=hand&week=A        typing it in, or changing it if it's already saved
 *   /import?step=done&week=A      it's in, and what's next
 */
const go = (query: Record<string, string | null | undefined>, how: "push" | "replace" = "push") => {
  const text = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  window.history[how === "push" ? "pushState" : "replaceState"](null, "", `/import${text ? `?${text}` : ""}`);
};
const stepNow = () => new URLSearchParams(window.location.search).get("step");
const shownFrom = (picture: Picture | null) => (picture ? { url: urlOf(picture.blob), width: picture.width, height: picture.height } : null);

export const ImportScreen = () => {
  const { school, user } = useBundle();
  const router = useRouter();
  const schedule = scheduleFor(school, user.yearGroup ?? 0);
  if (schedule) return <Flow schedule={schedule} />;
  return (
    <div className="start">
      <Bar onClose={() => router.push("/today")} />
      <EmptyState title={`Year ${user.yearGroup} isn’t ready yet`} action={<Button variant="primary" href="/today">Go to Today</Button>}>
        Your year runs to different bells, and we don’t have those yet. Once we do, you can add your timetable here.
      </EmptyState>
    </div>
  );
};

const Flow = ({ schedule }: { schedule: BellSchedule }) => {
  const router = useRouter();
  const params = useSearchParams();
  const { school, timetable, user } = useBundle();
  const context = useDayContext();
  const today = useToday();
  const schoolYear = schoolYearFor(school, today);
  const yearGroup = user.yearGroup ?? 0;
  const who = useMemo(() => ({ userId: user.id, yearGroup, schoolYear }), [user.id, yearGroup, schoolYear]);
  const saved = timetable?.schoolYear === schoolYear && timetable.yearGroup === yearGroup ? timetable : null;
  const has = useCallback((week: Week) => hasClasses(saved, week, schedule), [saved, schedule]);

  // ---- Where they are
  const asked = params.get("week") === "A" ? "A" : params.get("week") === "B" ? "B" : null;
  const step = params.get("step");
  const byHand = params.get("by") === "hand" || params.get("mode") === "edit";
  const stored = useSyncExternalStore(watchDrafts, () => storedDraft("new"), () => null);
  const kept = useMemo(() => {
    const found = parseDraft(stored, who);
    return found && { ...found, week: fitTo(found.week, schedule) };
  }, [stored, who, schedule]);

  const [picture, setPicture] = useState<Picture | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [handover, setHandover] = useState<Work | null>(null);
  const [landing, setLanding] = useState(false);
  const [dragging, setDragging] = useState(false);
  const stage = useRef<HTMLImageElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const dots = useDots();
  useEffect(holdUrls, []);

  /** Which week to suggest: the one they asked for, the one they haven't got, or the one that's on. */
  const likely = asked ?? (has("A") !== has("B") ? (has("A") ? "B" : "A") : cycleAt(context, today)[0].week);

  const reader = useReader(schedule, ({ draft, boxes }, { picture: read }) => {
    const { week, notices, weekNote } = fromImport(draft, schedule);
    const work: Work = { ...who, origin: "picture", letter: draft.week ?? likely, letterNote: weekNote, notices, week, boxes, asked: false };
    keepDraft("new", work);
    setPicture(read);
    setHandover(work);
    setLanding(dots.active());
    go({ step: "check" }, "replace");
  });
  const { job } = reader;

  const view = byHand ? "edit" : step === "check" && (kept || handover) ? "edit" : step === "reading" && job ? "reading" : step === "done" && asked && saved && has(asked) ? "done" : step === "reading" ? "opening" : "start";

  // Going back while it's being read stops it. The address is ahead of what's on screen for a moment, so it's the address that counts.
  const { clear } = reader;
  useEffect(() => {
    if (view === "reading" || view === "opening" || !job || stepNow() === "reading") return;
    clear();
    if (stepNow() !== "check") dots.stop();
  }, [view, job, clear, dots]);

  // The picture from before a refresh, or before signing in again.
  const { wait } = reader;
  useEffect(() => {
    if (view !== "opening" && !(view === "edit" && !picture)) return;
    let gone = false;
    void readKeptPicture(user.id).then((found) => {
      if (gone) return;
      if (view === "edit") return found && setPicture(found);
      if (found) wait(found, asked);
      else go({ week: asked }, "replace");
    });
    return () => { gone = true; };
  }, [view, picture, user.id, asked, wait]);

  // ---- A picture arrives
  const read = async (file: File) => {
    if (view === "reading" && !job?.trouble) return;
    if (kept && countClasses(kept.week) && !(await confirm({ title: `Leave week ${kept.letter} unfinished?`, body: "You have a week here that isn’t saved. Reading a new picture takes its place.", action: "Read the new one" }))) return;
    setProblem(null);
    try {
      const ready = await preparePicture(file);
      dropDraft("new");
      setHandover(null);
      dots.stop();
      void keepPicture(ready, user.id);
      // The week in the address is one they asked for, unless they've come from saving or changing it.
      const wanted = view === "start" || view === "reading" ? asked : null;
      void reader.read(ready, wanted);
      go({ step: "reading", week: wanted }, stepNow() === "reading" ? "replace" : "push");
    } catch (error) {
      const message = error instanceof Error && error.name === "PictureError" ? error.message : "That picture didn’t open. Try choosing it again.";
      if (view === "start") setProblem(message);
      else toast(message, { tone: "danger" });
    }
  };
  const latest = useRef(read);
  useEffect(() => { latest.current = read; });
  useEffect(() => {
    let depth = 0;
    const withFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const onEnter = (event: DragEvent) => { if (withFiles(event)) { depth++; setDragging(true); } };
    const onLeave = (event: DragEvent) => { if (withFiles(event) && --depth <= 0) { depth = 0; setDragging(false); } };
    // Without this, missing the page by a little would open the picture and lose their place.
    const onOver = (event: DragEvent) => { if (withFiles(event)) { event.preventDefault(); event.dataTransfer!.dropEffect = "copy"; } };
    const onDrop = (event: DragEvent) => {
      if (!withFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      const file = pictureIn(event.dataTransfer);
      if (file) void latest.current(file);
    };
    const onPaste = (event: ClipboardEvent) => {
      const file = pictureIn(event.clipboardData);
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(event.target.tagName);
      if (file) {
        event.preventDefault();
        void latest.current(file);
      } else if (!typing && !stepNow()) toast("There’s no picture to paste. Take the screenshot again, then paste it here.");
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("paste", onPaste);
    };
  }, []);

  // ---- The dots, from the picture to the week
  const { cover, gather, land } = dots;
  const reading = view === "reading" ? job : null;
  const calm = reading && !reading.trouble ? reading.picture : null;
  useEffect(() => { if (calm && stage.current) cover(stage.current, calm.blob); }, [calm, cover]);
  const failed = Boolean(reading?.trouble);
  useEffect(() => { if (failed) void gather(); }, [failed, gather]);
  const boxes = handover?.boxes ?? null;
  useLayoutEffect(() => {
    if (!landing || view !== "edit" || !editor.current) return;
    void land(editor.current, boxes).then(() => setLanding(false));
  }, [landing, view, boxes, land]);

  // ---- Moving on
  const cancel = () => {
    clear();
    dots.stop();
    void dropPicture();
    go({ week: asked }, "replace");
  };
  const startByHand = async () => {
    const other = kept && kept.origin === "picture" && countClasses(kept.week) > 0;
    if (other && !(await confirm({ title: `Leave week ${kept.letter} unfinished?`, body: "You have a week here that isn’t saved. Starting another takes its place.", action: "Start another" }))) return;
    if (other) dropDraft("new");
    clear();
    dots.stop();
    void dropPicture();
    setPicture(null);
    setHandover(null);
    // Asked for by letter, a week that's saved is opened to be changed. From here it's being typed in again.
    go({ by: "hand", week: asked && !has(asked) ? asked : null }, stepNow() === "reading" ? "replace" : "push");
  };
  /** Worked out once, on the way in. Saving a new week makes it a saved week, and that mustn't change what's open while it's being saved. */
  const opening = (): Opening => {
    const slot: Slot = byHand && asked && has(asked) ? `edit-${asked}` : "new";
    if (slot !== "new") {
      const mine = readDraft(slot, who);
      return { slot, restored: Boolean(mine), work: (mine && { ...mine, week: fitTo(mine.week, schedule) }) ?? { ...who, origin: "edit", letter: asked!, letterNote: null, notices: [], week: fromTimetable(saved, asked, schedule), boxes: null, asked: false } };
    }
    const mine = readDraft("new", who);
    if (mine && (!byHand || mine.origin !== "picture")) return { slot, restored: !handover, work: { ...mine, week: fitTo(mine.week, schedule) } };
    if (handover && !byHand) return { slot, restored: false, work: handover };
    return { slot, restored: false, work: { ...who, origin: "hand", letter: likely, letterNote: null, notices: [], week: fromTimetable(saved, null, schedule), boxes: null, asked: false } };
  };
  const close = (slot: Slot = "new") => {
    const unsaved = view === "edit" ? readDraft(slot, who) : null;
    const back = window.location.pathname + window.location.search;
    router.push(slot === "new" ? "/today" : "/settings");
    if (unsaved) toast(slot === "new" ? "Your week is kept here until tomorrow" : "Your changes are kept here until tomorrow", { action: { label: "Carry on", run: () => router.push(slot === "new" ? "/import?step=check" : back) } });
  };

  return (
    <>
      {view === "start" && (
        <StartScreen
          letter={asked} has={has} schoolYear={schoolYear} problem={problem} onFile={(file) => void read(file)} onByHand={() => void startByHand()} onClose={() => close()}
          unfinished={kept && countClasses(kept.week) ? { letter: kept.letter, week: kept.week, slots: slotsFor(schedule, kept.week, false) } : null}
          onCarryOn={() => go({ step: "check" })}
          onDiscard={() => { dropDraft("new"); void dropPicture(); setHandover(null); setPicture(null); }}
        />
      )}
      {view === "reading" && job && (
        <ReadingScreen
          picture={shownFrom(job.picture)!} stage={stage} letter={job.letter} trouble={job.trouble} queued={job.queued} covered={dots.covered} still={dots.cant}
          onCancel={cancel} onAgain={() => void reader.read(job.picture, job.letter)} onAnother={cancel} onByHand={() => void startByHand()}
          onSignIn={() => leaveFor(`/sign-in?next=${encodeURIComponent(window.location.pathname + window.location.search)}`)}
        />
      )}
      {view === "edit" && (
        <div ref={editor} className="page">
          <Opened key={`${byHand} ${asked}`} open={opening}>
            {({ slot, work, restored }) => (
              <Editor
                slot={slot} work={work} restored={restored} schedule={schedule} picture={work.origin === "picture" ? shownFrom(picture) : null} landing={landing} onClose={() => close(slot)}
                onAnotherPicture={() => go({ week: asked })}
                onSaved={(letter) => {
                  void dropPicture();
                  if (slot === "new") return go({ step: "done", week: letter }, "replace");
                  toast(`Week ${letter} saved`);
                  router.push("/week");
                }}
              />
            )}
          </Opened>
        </div>
      )}
      {view === "done" && asked && saved && (
        <div className="page">
          <DoneScreen
            letter={asked} timetable={saved} onClose={() => router.push("/today")} onAdd={(week) => go({ week })}
            onCopy={(week) => {
              const work: Work = { ...who, origin: "copy", letter: week, letterNote: null, notices: [], week: fromTimetable(saved, asked, schedule), boxes: null, asked: false };
              keepDraft("new", work);
              setHandover(work);
              setPicture(null);
              go({ step: "check" });
            }}
          />
        </div>
      )}
      {dragging && <div aria-hidden className="dropping"><span>Drop it to read it</span></div>}
    </>
  );
};

/** Works out what to open once, when it's opened, and hands over the same thing from then on. */
type Opening = { slot: Slot; work: Work; restored: boolean };
const Opened = ({ open, children }: { open: () => Opening; children: (opened: Opening) => React.ReactNode }) => {
  const [opened] = useState(open);
  return children(opened);
};
