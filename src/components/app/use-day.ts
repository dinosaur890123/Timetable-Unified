"use client";

import { useMemo } from "react";
import { useAppState, useClock24, useDayContext } from "@/lib/client/app";
import { useMinute, useToday } from "@/lib/client/clock";
import { nowIn, toBlocks, todayView, type Block, type Now, type TodayView } from "@/lib/client/day";
import { resolveDay } from "@/lib/timetable/engine";
import { arcAt, fiveArcs } from "../ring/day-arcs";
import { useUi } from "./ui-state";

export const useTodayView = (): TodayView => {
  const context = useDayContext();
  const date = useToday();
  const minutes = useMinute();
  const chosen = useUi("day");
  const selected = chosen?.chosenOn === date ? chosen.date : null;
  const clock24 = useClock24();
  return useMemo(() => todayView({ context, now: { date, minutes }, selected, clock24 }), [context, date, minutes, selected, clock24]);
};

export type LiveDay = { date: string; minutes: number; blocks: Block[]; known: boolean; now: Now };

/** Today as it stands, whatever page they're on. Null when there's no school today. */
export const useLiveDay = (): LiveDay | null => {
  const context = useDayContext();
  const date = useToday();
  const minutes = useMinute();
  const day = useMemo(() => resolveDay(context, date), [context, date]);
  const blocks = useMemo(() => toBlocks(day.slots), [day]);
  if (day.status !== "school" || !blocks.length) return null;
  const known = !day.missingWeek;
  return { date, minutes, blocks, known, now: nowIn(blocks, minutes, known) };
};

/** Which arc of the logo is lit. The first one, as in the logo itself, unless there's a class on. */
export const useDayArc = (): number => {
  const { bundle } = useAppState();
  const date = useToday();
  const minutes = useMinute();
  const arcs = useMemo(() => {
    if (!bundle) return null;
    const { school, timetable, user } = bundle;
    const day = resolveDay({ school, timetable, yearGroup: user.yearGroup ?? 0, flipWeeks: user.prefs.flipWeeks }, date);
    return fiveArcs(toBlocks(day.slots), !day.missingWeek);
  }, [bundle, date]);
  return Math.max(0, arcs ? arcAt(arcs, minutes) : 0);
};
