"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

/**
 * Keyboard shortcuts. Single letters only count when nobody's typing and nothing's open on top, and they can be turned off,
 * because they get in the way of some assistive tech (WCAG 2.1.4). Ctrl or Cmd K always works.
 */
const KEY = "synchron:hotkeys";
const listeners = new Set<() => void>();
let enabled: boolean | null = null;
const read = () => {
  if (enabled === null) {
    try {
      enabled = localStorage.getItem(KEY) !== "off";
    } catch {
      enabled = true;
    }
  }
  return enabled;
};
export const setHotkeys = (on: boolean) => {
  enabled = on;
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // For this visit only, then.
  }
  listeners.forEach((tell) => tell());
};
export const useHotkeysOn = () => useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, read, () => true);

const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) && !/^(checkbox|radio)$/.test((target as HTMLInputElement).type ?? "");
const busyElsewhere = () => Boolean(document.querySelector("dialog[open], .pop"));

/** `useHotkeys({ t: goToday, ArrowLeft: previousDay })`, by `event.key`, any case. */
export const useHotkeys = (keys: Record<string, (event: KeyboardEvent) => void>, active = true) => {
  const latest = useRef(keys);
  useEffect(() => { latest.current = keys; });
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat || typing(event.target) || busyElsewhere()) return;
      if (event.key.length === 1 && !read()) return;
      // Arrows belong to whatever's focused, if it uses them.
      if (event.key.startsWith("Arrow") && event.target instanceof HTMLElement && event.target.closest('[role="slider"], [role="radiogroup"], [role="tablist"]')) return;
      const run = latest.current[event.key] ?? latest.current[event.key.toLowerCase()];
      if (!run) return;
      event.preventDefault();
      run(event);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);
};
