"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { Bundle, Prefs, Task } from "@/lib/api/contract";
import type { Context } from "@/lib/timetable/engine";
import type { Timetable } from "@/lib/timetable/types";
import { api } from "./api";
import { noteServerTime } from "./clock";
import { leaveFor } from "./navigate";
import { createStore, LOADING, STORE_KEY, type AppState } from "./store";

/** The one store for the page, and the hooks that read it. `AppProvider` starts it. */

const nowhere: Pick<Storage, "getItem" | "setItem" | "removeItem"> = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const deviceStorage = () => {
  try {
    return typeof window === "undefined" ? nowhere : window.localStorage;
  } catch {
    return nowhere;
  }
};

let refused: (message: string) => void = () => {};
export const onRefused = (tell: (message: string) => void) => { refused = tell; };

export const store = createStore({
  api,
  storage: deviceStorage(),
  onServerTime: noteServerTime,
  onRefused: (message) => refused(message),
  onCleared: () => leaveFor("/"),
});

// Seldom, because every refresh wakes the database, and a free one only has so many hours in a month. What a student changes is
// sent as they change it. This is only for things that change somewhere else.
const REFRESH_AFTER = 5 * 60_000;
const REFRESH_EVERY = 30 * 60_000;

/** Runs the store for as long as the app is open. */
export const runStore = () => {
  store.start();
  const freshen = (age: number) => () => {
    if (!document.hidden && Date.now() - (store.get().syncedAt ?? 0) > age) void store.refresh();
  };
  const onVisible = freshen(REFRESH_AFTER);
  const onOnline = () => void store.refresh();
  const onStorage = (event: StorageEvent) => { if (event.key === STORE_KEY || event.key === null) store.reread(); };
  const regularly = setInterval(freshen(REFRESH_EVERY - 1000), REFRESH_EVERY);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", onOnline);
  window.addEventListener("storage", onStorage);
  return () => {
    store.stop();
    clearInterval(regularly);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("storage", onStorage);
  };
};

export const useAppState = (): AppState => useSyncExternalStore(store.subscribe, store.get, () => LOADING);

/** The bundle. Only for components inside `Ready`, which don't exist until there is one. */
export const useBundle = (): Bundle => {
  const { bundle } = useAppState();
  if (!bundle) throw new Error("useBundle needs the app to be ready");
  return bundle;
};

export const useUser = () => useBundle().user;
export const usePrefs = (): Prefs => useBundle().user.prefs;
export const useClock24 = () => usePrefs().clock24;

/** What the timetable engine needs to know about this student. */
export const useDayContext = (): Context => {
  const { school, timetable, user } = useBundle();
  const { yearGroup, prefs: { flipWeeks } } = user;
  return useMemo(() => ({ school, timetable, yearGroup: yearGroup ?? 0, flipWeeks }), [school, timetable, yearGroup, flipWeeks]);
};

// ---- Things a student can do ---------------------------------------------------------------------------------------------

export const patchPrefs = (prefs: Partial<Prefs>) => store.patchProfile({ prefs });

const stamp = (previous?: string) => {
  const now = new Date().toISOString();
  // The newest change wins, so a change is always newer than the one before it, whatever the device's clock is doing.
  return previous && previous >= now ? new Date(Date.parse(previous) + 1).toISOString() : now;
};

export const addTask = (task: Pick<Task, "title"> & Partial<Pick<Task, "notes" | "subjectId" | "due" | "dueSlotId">>): Task => {
  const at = stamp();
  const made: Task = { id: crypto.randomUUID(), notes: "", subjectId: null, due: null, dueSlotId: null, doneAt: null, createdAt: at, updatedAt: at, ...task };
  store.saveTask(made);
  return made;
};
export const updateTask = (task: Task, patch: Partial<Task>) => store.saveTask({ ...task, ...patch, updatedAt: stamp(task.updatedAt) });
export const setTaskDone = (task: Task, done: boolean) => updateTask(task, { doneAt: done ? stamp() : null });
export const removeTask = (task: Task) => store.deleteTask(task.id);
/** Puts back a task that was just deleted. */
export const restoreTask = (task: Task) => updateTask(task, {});

export const updateSubject = (timetable: Timetable, id: string, patch: { name?: string; short?: string; colour?: number }) =>
  store.saveTimetable({ ...timetable, subjects: timetable.subjects.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
