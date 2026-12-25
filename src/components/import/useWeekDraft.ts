"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { countClasses, record, redo, startHistory, undo, type WeekDraft } from "@/lib/client/import/editor";
import { dropDraft, keepDraft, type Kept, type Slot } from "@/lib/client/import/keep";
import type { Week } from "@/lib/timetable/types";
import type { Change } from "./ClassPanel";

/** What's being worked on, before it's kept. */
export type Work = Omit<Kept, "v" | "at">;

/** The week being edited: changes with undo, all of it kept on this device as it goes. */
export const useWeekDraft = (slot: Slot, work: Work, restored: boolean) => {
  const [history, setHistory] = useState(() => startHistory(work.week));
  const [about, setAbout] = useState({ letter: work.letter, letterNote: work.letterNote, notices: work.notices, asked: work.asked });
  const finished = useRef(false);
  /** This browser wouldn't keep it, so leaving really would lose it. */
  const atRisk = useRef(false);

  const change: Change = useCallback((next, tag) => setHistory((h) => record(h, next(h.now), tag ?? null)), []);
  // A saved week that hasn't been touched, or an empty one, is nothing to keep.
  const started = slot === "new" ? countClasses(history.now) > 0 : restored || history.past.length > 0;
  useEffect(() => {
    if (finished.current) return;
    if (!started) dropDraft(slot);
    atRisk.current = started && !keepDraft(slot, { ...work, ...about, week: history.now });
  }, [slot, work, about, history.now, started]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (atRisk.current) event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return {
    week: history.now,
    change,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo: useCallback(() => setHistory(undo), []),
    redo: useCallback(() => setHistory(redo), []),
    /** Goes back to how it was, in a way that can itself be undone. */
    reset: useCallback((to: WeekDraft) => setHistory((h) => record(h, to)), []),
    ...about,
    setLetter: useCallback((letter: Week) => setAbout((a) => ({ ...a, letter, letterNote: null })), []),
    dismissNotice: useCallback((message: string) => setAbout((a) => ({ ...a, notices: a.notices.filter((n) => n !== message) })), []),
    setAsked: useCallback(() => setAbout((a) => ({ ...a, asked: true })), []),
    started,
    wouldBeLost: useCallback(() => atRisk.current, []),
    /** Saved, so there's nothing to keep any more. */
    finish: useCallback(() => { finished.current = true; atRisk.current = false; dropDraft(slot); }, [slot]),
  };
};
