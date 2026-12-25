"use client";

import { ImageUp } from "lucide-react";
import type { TodayView } from "@/lib/client/day";
import { Button } from "../ui/Button";
import { Notice } from "../ui/Page";

const words = (view: { gap: TodayView["gap"]; year: number; shown: { week: "A" | "B" | null } }): { text: string; action: string; href: string } | null => {
  const week = view.shown.week;
  switch (view.gap) {
    case "no-timetable":
      return { text: "These are your school’s bells. Add your timetable and your classes go in them.", action: "Add your timetable", href: "/import" };
    case "old-timetable":
      return { text: `Your timetable is from last year, so it isn’t shown. Add your ${view.year} one when you get it.`, action: `Add ${view.year}`, href: "/import" };
    case "missing-week":
      return { text: `Week ${week} isn’t here yet, so only the bells are shown.`, action: `Add week ${week}`, href: `/import?week=${week}` };
    default:
      return null;
  }
};

/** Says why classes are missing and what to do about it. Nothing when they aren't. */
export const GapNotice = ({ view, className }: { view: { gap: TodayView["gap"]; year: number; shown: { week: "A" | "B" | null } }; className?: string }) => {
  const say = words(view);
  if (!say) return null;
  return (
    <Notice className={className} action={<Button variant="primary" size="sm" href={say.href} icon={<ImageUp size={16} />}>{say.action}</Button>}>
      {say.text}
    </Notice>
  );
};
