"use client";

import { useSyncExternalStore } from "react";

/**
 * Small things more than one part of the app needs to open or change: the search box, a subject's sheet, the day Today is
 * showing. Kept out of the address bar, because none of them is a place.
 */
type UiState = {
  palette: false | { query: string };
  subject: string | null;
  /** The day someone's gone to on Today, and the day they did it, because it only means anything until midnight. */
  day: { date: string; chosenOn: string } | null;
  shortcuts: boolean;
  feedback: boolean;
};
let state: UiState = { palette: false, subject: null, day: null, shortcuts: false, feedback: false };
const listeners = new Set<() => void>();

export const setUi = (patch: Partial<UiState>) => {
  state = { ...state, ...patch };
  listeners.forEach((tell) => tell());
};
const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
export const useUi = <K extends keyof UiState>(key: K): UiState[K] => useSyncExternalStore(subscribe, () => state[key], () => state[key]);

/** Shows a day on Today. Showing today itself is the same as following the clock, unless they step back to it once it's over. */
export const goToDay = (date: string, chosenOn: string) => setUi({ day: { date, chosenOn } });
export const backToNow = () => setUi({ day: null });

export const openPalette = (query = "") => setUi({ palette: { query } });
export const openSubject = (subject: string) => setUi({ subject });
