import { useSyncExternalStore } from "react";
import { addDays, sydneyTime, toMinutes, type SchoolTime } from "@/lib/timetable/time";

/**
 * The one clock. It ticks on the second, in Sydney time, and stops while nobody can see it. Components read what they need
 * with `useNow`, so a tick only renders something whose answer has changed. Per-second text is written through a ref (see
 * `Countdown`).
 *
 * In development `?at=2026-05-11T09:20` moves the clock there and it carries on ticking, for the rest of the tab's life.
 * Add `&speed=30` to hurry it along, and `?at=now` puts it back. None of that exists in production.
 */

const CAN_OVERRIDE = process.env.NODE_ENV !== "production";
const KEY = "synchron:at";

type Shift = { from: number; at: number; speed: number };
let shift: Shift | null = null;
/** How far this device's clock is out, going by the server. */
let drift = 0;

/** Epoch milliseconds for a Sydney wall-clock time such as "2026-05-11T09:20" or "2026-05-11T09:20:30". */
export const fromSydney = (text: string): number | null => {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/.exec(text);
  if (!match) return null;
  const minutes = toMinutes(match[2]) + Number(match[3] ?? 0) / 60;
  const guess = Date.parse(`${match[1]}T00:00:00Z`) + minutes * 60_000;
  // Ask what Sydney's clock says at the guess, and correct by the difference. Twice, in case that crosses a clock change.
  let at = guess;
  for (let i = 0; i < 2; i++) {
    const seen = sydneyTime(new Date(at));
    at += guess - (Date.parse(`${seen.date}T00:00:00Z`) + seen.minutes * 60_000);
  }
  return Math.round(at);
};

const readOverride = () => {
  if (!CAN_OVERRIDE || typeof window === "undefined") return;
  try {
    const params = new URLSearchParams(window.location.search);
    const text = params.get("at");
    if (text === "now") sessionStorage.removeItem(KEY);
    const at = text ? fromSydney(text) : null;
    if (at !== null) sessionStorage.setItem(KEY, JSON.stringify({ from: Date.now(), at, speed: Number(params.get("speed")) || 1 } satisfies Shift));
    shift = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
  } catch {
    shift = null;
  }
};
readOverride();

export const nowMs = () => (shift ? shift.at + (Date.now() - shift.from) * shift.speed : Date.now() + drift);
export const schoolNow = (): SchoolTime => sydneyTime(new Date(nowMs()));

/** Bells are only worth counting down to if the clock's right, so a phone that's minutes out is corrected. */
export const noteServerTime = (serverTime: string, sentAt: number, receivedAt: number) => {
  const out = Date.parse(serverTime) - (sentAt + receivedAt) / 2;
  const next = Number.isFinite(out) && Math.abs(out) > 5000 ? out : 0;
  if (Math.abs(next - drift) < 1000) return;
  drift = next;
  tick();
};

const listeners = new Set<() => void>();
let current: SchoolTime | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const schedule = () => {
  clearTimeout(timer);
  if (!listeners.size || document.hidden) return;
  const speed = shift?.speed ?? 1;
  // Just after the second turns over, so it never shows the one before.
  timer = setTimeout(tick, Math.max(16, (1000 - (nowMs() % 1000)) / speed + 4));
};
const tick = () => {
  current = schoolNow();
  listeners.forEach((tell) => tell());
  if (typeof document !== "undefined") schedule();
};
const onVisible = () => (document.hidden ? clearTimeout(timer) : tick());

export const subscribeClock = (tell: () => void) => {
  if (!listeners.size) {
    current = schoolNow();
    document.addEventListener("visibilitychange", onVisible);
  }
  listeners.add(tell);
  if (listeners.size === 1) schedule();
  return () => {
    listeners.delete(tell);
    if (listeners.size) return;
    clearTimeout(timer);
    current = null;
    document.removeEventListener("visibilitychange", onVisible);
  };
};

export const readClock = (): SchoolTime => (current ??= schoolNow());

const NOWHERE: SchoolTime = { date: "2026-01-01", minutes: 0 };

/** Reads the clock down to a string, number or boolean, and renders only when that changes. */
export const useNow = <T extends string | number | boolean | null>(read: (time: SchoolTime) => T): T =>
  useSyncExternalStore(
    subscribeClock,
    () => read(readClock()),
    () => read(NOWHERE),
  );

export const useToday = () => useNow((t) => t.date);
/** Whole minutes past midnight. Every bell is on one, so this is often enough for anything but the seconds. */
export const useMinute = () => useNow((t) => Math.floor(t.minutes));

export const secondsUntil = (minutes: number, time: SchoolTime) => Math.max(0, Math.round((minutes - time.minutes) * 60));
export const dayAfter = (date: string) => addDays(date, 1);
