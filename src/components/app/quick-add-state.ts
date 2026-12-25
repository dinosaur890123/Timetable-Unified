"use client";

import { useSyncExternalStore } from "react";

/** Adding a task from anywhere: a small dialog with the same box as the Tasks page. */
type State = { open: boolean; subjectId: string | null };
let state: State = { open: false, subjectId: null };
const listeners = new Set<() => void>();
const set = (next: State) => { state = next; listeners.forEach((tell) => tell()); };

export const openQuickAdd = (subjectId: string | null = null) => set({ open: true, subjectId });
export const closeQuickAdd = () => set({ ...state, open: false });
export const useQuickAdd = () => useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => state, () => state);
