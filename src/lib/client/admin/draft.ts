"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { AdminSchool } from "@/lib/api/contract";
import { describeChanges, type Change } from "@/lib/timetable/changes";
import type { SchoolData } from "@/lib/timetable/types";
import { api, ApiError } from "../api";
import { store } from "../app";
import { asApiError, makeResource, noteRefusal, useResource } from "./data";
import { mergeSchools, sameSchool, schoolProblems, type Problem } from "./school";

/**
 * The bells, terms and days being edited. Nothing reaches a student until it's saved, and it's all saved at once. The draft lives in
 * memory, so moving around the app doesn't lose it, and closing the tab asks first.
 */

type Draft = {
  /** What was on the server when this draft was started, or null when nothing's been changed. */
  base: AdminSchool | null;
  school: SchoolData | null;
};

let draft: Draft = { base: null, school: null };
const listeners = new Set<() => void>();
const NO_DRAFT: Draft = { base: null, school: null };

export const school = makeResource<AdminSchool>(() => api.admin.school());

const askFirst = (event: BeforeUnloadEvent) => event.preventDefault();
const set = (next: Draft) => {
  const was = draft.school !== null;
  draft = next;
  const is = next.school !== null;
  if (was !== is) {
    // The service worker looks for this before it reloads a page nobody's looking at.
    if (is) document.body.setAttribute("data-unsaved", "");
    else document.body.removeAttribute("data-unsaved");
    if (is) window.addEventListener("beforeunload", askFirst);
    else window.removeEventListener("beforeunload", askFirst);
  }
  listeners.forEach((tell) => tell());
};

export const editSchool = (change: (school: SchoolData) => SchoolData) => {
  const base = draft.base ?? school.get().data;
  if (!base) return;
  const next = change(draft.school ?? base.school);
  set(sameSchool(next, base.school) ? NO_DRAFT : { base, school: next });
};
export const discardDraft = () => set(NO_DRAFT);

export type Clash = { changes: Change[]; clashes: string[] };
type Saved = { ok: true; undo: () => Promise<void> } | { ok: false; clash: Clash };

const send = async (next: SchoolData, version: string) => {
  const saved = await api.admin.putSchool(next, version);
  school.put((data) => ({ ...data, ...saved }));
  void store.refresh(); // so this admin's own Today is right too
  void school.refresh();
};

/** Takes whatever another admin has saved since and puts this draft back on top of it. */
export const catchUp = async (): Promise<Clash | null> => {
  await school.refresh();
  const { data: latest, error } = school.get();
  if (error) throw error;
  if (!latest || !draft.base || !draft.school || latest.version === draft.base.version) return null;
  const merged = mergeSchools(draft.base.school, draft.school, latest.school);
  const clash = { changes: describeChanges(draft.base.school, latest.school), clashes: merged.clashes };
  set(sameSchool(merged.school, latest.school) ? NO_DRAFT : { base: latest, school: merged.school });
  return clash;
};

/** Saves the draft. Throws an ApiError if it can't be reached or isn't accepted, and the draft stays. */
export const saveDraft = async (): Promise<Saved> => {
  const { base, school: next } = draft;
  if (!base || !next) throw new ApiError("bad_request", "There’s nothing to save.");
  try {
    await send(next, base.version);
  } catch (error) {
    noteRefusal(error);
    const failure = asApiError(error);
    const clash = failure.code === "conflict" ? await catchUp() : null;
    if (clash) return { ok: false, clash };
    throw failure;
  }
  set(NO_DRAFT);
  const { version } = school.get().data!;
  return { ok: true, undo: () => send(base.school, version) };
};

export type SchoolDraft = {
  /** The school as it would be after saving. */
  school: SchoolData;
  saved: SchoolData;
  usage: AdminSchool["usage"];
  dirty: boolean;
  problems: Problem[];
  /** Empty while something needs fixing, because half-typed times can't be described. */
  changes: Change[];
  /** Another admin has saved since this draft was started. */
  behind: boolean;
};

export const useDraft = (): Draft => useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => draft, () => NO_DRAFT);
export const useUnsaved = () => useDraft().school !== null;

export const useSchoolDraft = () => {
  const fetched = useResource(school);
  const { base, school: edited } = useDraft();
  const { data } = fetched;
  const value = useMemo((): SchoolDraft | null => {
    if (!data) return null;
    const saved = base?.school ?? data.school;
    const current = edited ?? saved;
    const problems = edited ? schoolProblems(edited) : [];
    return { school: current, saved, usage: data.usage, dirty: edited !== null, problems, changes: edited && !problems.length ? describeChanges(saved, edited) : [], behind: base !== null && base.version !== data.version };
  }, [data, base, edited]);
  return { ...fetched, value };
};
