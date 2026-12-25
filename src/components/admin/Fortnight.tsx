"use client";

import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { AdminOverview } from "@/lib/api/contract";
import { mediumDate } from "@/lib/client/format";
import { formatDate } from "@/lib/timetable/time";
import { Button } from "../ui/Button";
import { Table, Td, Th } from "../ui/Page";

type Day = AdminOverview["daily"][number];
const ROWS = [
  { key: "active", name: "Active", said: "active" },
  { key: "signups", name: "Signed up", said: "signed up" },
  { key: "imports", name: "Imports", said: "imports" },
] as const;

/**
 * Three small charts on one set of dates. They count very different things, so each has its own height, with its highest day's number
 * written over it. Pointing at a day, or moving to it with the arrow keys, puts that day's numbers on the left.
 */
export const Fortnight = ({ days }: { days: Day[] }) => {
  const last = days.length - 1;
  const [chosen, setChosen] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const at = chosen ?? last;
  const day = days[at];
  const when = at === last ? "Today" : mediumDate(day.date);

  const point = (event: PointerEvent<HTMLDivElement>) => {
    const plot = event.currentTarget.querySelector(".fortnight__days")!.getBoundingClientRect();
    const i = Math.floor(((event.clientX - plot.left) / plot.width) * days.length);
    setChosen(i < 0 ? null : Math.min(last, i));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: last }[event.key];
    if (event.key === "Escape") setChosen(null);
    if (to === undefined) return;
    event.preventDefault();
    setChosen(Math.max(0, Math.min(last, to)));
  };

  return (
    <section aria-label="The last 14 days">
      <div className="mb-1 flex min-h-8 items-center justify-between gap-4">
        <h2 className="text-lead font-semibold">The last 14 days</h2>
        <Button size="sm" variant="ghost" className="-mr-3" onClick={() => setTable(!table)}>{table ? "Show as a chart" : "Show as a table"}</Button>
      </div>
      {table ? (
        <Table label="The last 14 days">
          <thead><tr><Th>Day</Th>{ROWS.map((r) => <Th key={r.key} number>{r.name}</Th>)}</tr></thead>
          <tbody>
            {[...days].reverse().map((d, i) => (
              <tr key={d.date}><Td className="whitespace-nowrap">{i === 0 ? "Today" : mediumDate(d.date)}</Td>{ROWS.map((r) => <Td key={r.key} number>{d[r.key]}</Td>)}</tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <div className="fortnight">
          <div
            className="fortnight__plot" tabIndex={0} role="slider" aria-label="Day" aria-valuemin={0} aria-valuemax={last} aria-valuenow={at}
            aria-valuetext={`${when}: ${ROWS.map((r) => `${day[r.key]} ${r.said}`).join(", ")}`}
            onKeyDown={onKeyDown} onBlur={() => setChosen(null)} onPointerMove={point} onPointerDown={point}
            onPointerLeave={(event) => { if (event.pointerType === "mouse") setChosen(null); }}
          >
            {chosen !== null && <span aria-hidden className="fortnight__band" style={{ "--at": at } as CSSProperties}><span /></span>}
            <span aria-hidden className="text-small text-fg-2">{when}</span>
            {ROWS.map((row) => {
              const most = Math.max(...days.map((d) => d[row.key]));
              const top = days.findLastIndex((d) => d[row.key] === most);
              return (
                <div key={row.key} aria-hidden className="fortnight__row">
                  <div className="pb-1">
                    <span className="block text-heading font-semibold">{day[row.key]}</span>
                    <span className="block text-small text-fg-2">{row.name}</span>
                  </div>
                  <div className="fortnight__days fortnight__bars">
                    {days.map((d, i) => (
                      <span key={d.date} className="fortnight__bar" data-on={i === at ? "" : undefined} style={{ height: d[row.key] ? `max(3px, ${(d[row.key] / most) * 100}%)` : 0 }}>
                        {i === top && most > 0 && <span className="fortnight__top">{most}</span>}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
            <div aria-hidden className="fortnight__row">
              <span />
              <div className="fortnight__days">
                {days.map((d, i) => (
                  <span key={d.date} className="fortnight__date" data-on={i === at ? "" : undefined}>
                    {formatDate(d.date, { weekday: "narrow" })}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
