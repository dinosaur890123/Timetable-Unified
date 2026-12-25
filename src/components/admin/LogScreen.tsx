"use client";

import type { AuditEntry } from "@/lib/api/contract";
import { useClock24, useUser } from "@/lib/client/app";
import { audit, useResource } from "@/lib/client/admin/data";
import { sentenceFor } from "@/lib/client/admin/words";
import { useToday } from "@/lib/client/clock";
import { longDate, relativeDay, sayTime } from "@/lib/client/format";
import { sydneyTime } from "@/lib/timetable/time";
import { PageHeader, Skeleton } from "../ui/Page";
import { Loaded } from "./Loaded";

const Contents = () => {
  const { data } = useResource(audit);
  const { email } = useUser();
  const clock24 = useClock24();
  const today = useToday();
  if (!data) return null;
  if (!data.length) return <p className="py-4 text-fg-2">Nothing yet. Anything an admin changes is written down here.</p>;
  const days = new Map<string, { entry: AuditEntry; minutes: number }[]>();
  for (const entry of data) {
    const { date, minutes } = sydneyTime(new Date(entry.createdAt));
    days.set(date, [...(days.get(date) ?? []), { entry, minutes: Math.floor(minutes) }]);
  }
  const heading = (date: string) => {
    const day = relativeDay(date, today);
    return /^(Today|Yesterday)$/.test(day) ? day : `${longDate(date)}${date.slice(0, 4) === today.slice(0, 4) ? "" : ` ${date.slice(0, 4)}`}`;
  };
  return (
    <div className="grid max-w-[46rem] gap-8">
      {[...days].map(([date, entries]) => (
        <section key={date} aria-label={heading(date)}>
          <h2 className="border-b border-line pb-2.5 font-semibold">{heading(date)}</h2>
          <ul>
            {entries.map(({ entry, minutes }) => {
              const { text, lines } = sentenceFor(entry, email);
              return (
                <li key={entry.id} className="flex flex-wrap gap-x-4 border-b border-line py-3 last:border-0">
                  <span className="w-19 shrink-0 text-fg-3 tabular-nums">{sayTime(minutes, clock24)}</span>
                  <div className="min-w-0 flex-[1_1_11rem] text-pretty [overflow-wrap:anywhere]">
                    <p>{text}</p>
                    {lines.length > 0 && <ul className="mt-1 grid gap-0.5 text-small text-fg-2">{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {data.length >= 200 && <p className="text-small text-fg-3">That’s the latest 200.</p>}
    </div>
  );
};

/** Who changed what, and when. */
export const LogScreen = () => {
  const list = useResource(audit);
  return (
    <>
      <PageHeader className="mb-7 max-md:mb-5" title="Log" subtitle="What admins have changed. Kept for a year." />
      <Loaded parts={[list]} retry={() => void audit.refresh()} skeleton={<div className="grid max-w-[46rem] gap-3"><Skeleton className="h-6 w-24" /><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div>}>
        <Contents />
      </Loaded>
    </>
  );
};
