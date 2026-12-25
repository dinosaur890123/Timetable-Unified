"use client";

import { useEffect, useRef } from "react";
import { useAppState } from "@/lib/client/app";
import { readClock, subscribeClock } from "@/lib/client/clock";
import { nameOf, type TodayView } from "@/lib/client/day";
import { weekdayOf } from "@/lib/timetable/time";
import { toast } from "../ui/Toast";
import type { Measured } from "./drop-digits";
import { Moon } from "./Moon";
import { impatience } from "./reloads";

const prefersLess = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The last bell of the week or the term, if someone's here to see it go. */
const useFridayBell = (view: TodayView, weekEnds: boolean) => {
  const lastBell = view.live ? (view.blocks.at(-1)?.end ?? null) : null;
  useEffect(() => {
    if (lastBell === null || !weekEnds || prefersLess()) return;
    let at: Measured | null = null;
    let drop: typeof import("./drop-digits") | null = null;
    let before = readClock().minutes;
    return subscribeClock(() => {
      const { minutes } = readClock();
      const left = lastBell - minutes;
      // Fetched a few minutes ahead, and measured in the last seconds, because the countdown leaves the page as the bell goes.
      if (left < 3 && left > 0) {
        void import("./drop-digits").then((m) => { drop = m; });
        if (left < 0.2) at = drop?.measureCountdown() ?? at;
      }
      const rung = before < lastBell && minutes >= lastBell && minutes - before < 0.6;
      before = minutes;
      if (rung && at && !document.hidden) drop?.dropDigits(at);
    });
  }, [lastBell, weekEnds]);
};

/** "Still English", for anyone who keeps refreshing. */
const useImpatience = (view: TodayView) => {
  const { offline } = useAppState();
  const latest = useRef({ view, offline });
  useEffect(() => { latest.current = { view, offline }; });
  useEffect(() => {
    // Long enough for the page to find out whether it's offline or out of date.
    const timer = setTimeout(() => {
      const { view: now, offline: away } = latest.current;
      if (away || document.hidden || now.away) return;
      const { focus, state, blocks, known } = now;
      const on = state === "class" ? focus.above : state === "holidays" || state === "weekend" || state === "off" ? (state === "holidays" ? "the holidays" : state === "weekend" ? "the weekend" : "a day off") : state === "after" ? "after school" : state === "before" ? "before school" : focus.above.toLowerCase();
      const remark = impatience(JSON.stringify([now.shown.date, blocks.map((b) => [b.start, nameOf(b, known), b.lesson?.room])]), on);
      if (remark) toast(remark, { lasts: 4200 });
    }, 1100);
    return () => clearTimeout(timer);
  }, []);
};

/** The small surprises that belong to Today. None of them is needed for anything. */
export const Moments = ({ view }: { view: TodayView }) => {
  const { today, night } = view;
  const weekEnds = weekdayOf(today.date) === 5 || today.term?.end === today.date;
  useFridayBell(view, weekEnds);
  useImpatience(view);
  return night ? <Moon night={today.date} headline={night.headline} detail={night.detail} /> : null;
};
