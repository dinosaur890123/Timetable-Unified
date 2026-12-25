"use client";

import { useState } from "react";
import type { AdminImport } from "@/lib/api/contract";
import { useClock24 } from "@/lib/client/app";
import { imports, overview, settings, useResource } from "@/lib/client/admin/data";
import { figuresFor, reasonFor } from "@/lib/client/admin/imports";
import { ago, dollars, smallCents } from "@/lib/client/admin/words";
import { nowMs } from "@/lib/client/clock";
import { plural } from "@/lib/client/format";
import { Button } from "../ui/Button";
import { Segmented } from "../ui/Choices";
import { cx } from "../ui/cx";
import { EmptyState, Notice, PageHeader, Skeleton } from "../ui/Page";
import { Loaded } from "./Loaded";

const COLUMNS = "sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.15fr)_minmax(0,0.75fr)_4rem] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.15fr)_minmax(0,0.75fr)_3rem_4rem]";

const Run = ({ run, clock24 }: { run: AdminImport; clock24: boolean }) => {
  const failed = run.status === "failed";
  return (
    <li className={cx("grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 gap-y-0.5 border-b border-line py-3 tabular-nums", COLUMNS)}>
      <span className="truncate">{run.userEmail ?? <span className="text-fg-3">Someone who’s since left</span>}</span>
      <span className={cx("min-w-0 text-pretty max-sm:col-start-1 max-sm:row-start-2 max-sm:text-small", failed ? "text-danger" : "text-fg-2")}>
        {failed ? reasonFor(run.errorCode).long : run.issues ? `Worked, with ${plural(run.issues, "thing")} to check` : "Worked"}
      </span>
      <span className="text-right text-fg-2 max-sm:text-small max-sm:text-fg-3 sm:text-left">{ago(run.createdAt, nowMs(), clock24)}</span>
      <span className="text-right text-fg-2 max-lg:hidden"><span className="sr-only">Took </span>{(run.durationMs / 1000).toFixed(run.durationMs < 9950 ? 1 : 0)} s</span>
      <span className="text-right text-fg-2 max-sm:text-small max-sm:text-fg-3"><span className="sr-only">Cost </span>{smallCents(run.costCents)}</span>
    </li>
  );
};

const Contents = () => {
  const { data: runs } = useResource(imports);
  const { data: limits } = useResource(settings);
  const { data: numbers } = useResource(overview);
  const clock24 = useClock24();
  const [show, setShow] = useState<"all" | "failed">("all");
  const [count, setCount] = useState(25);
  if (!runs || !limits || !numbers) return null;
  const figures = figuresFor(runs);
  const shown = show === "all" ? runs : runs.filter((r) => r.status === "failed");
  const { spendCents, capCents } = numbers.imports;
  const off = !numbers.working.importing ? "Importing isn’t set up. It needs an OpenAI key in Vercel, and until then students add their classes by hand."
    : !limits.importsEnabled ? "Importing is switched off, so students are adding their classes by hand."
    : spendCents >= capCents ? `This month’s ${dollars(capCents)} is spent, so importing has stopped until next month.` : null;
  return (
    <>
      <div className="mb-8 max-w-[46rem] text-pretty">
        {off ? <Notice tone="warn" className="mb-4" action={<Button size="sm" href="/admin/settings">Settings</Button>}>{off}</Notice> : null}
        {runs.length > 0 && (
          <>
            <p className="text-lead">
              {figures.failed === 0 ? `All of the last ${figures.count} worked.` : `${Math.round(figures.rate * 100)}% of the last ${figures.count} worked.`}
              {figures.seconds > 0 && ` They usually take about ${Math.round(figures.seconds)} seconds`}{figures.costCents > 0 && ` and cost about ${figures.costCents.toFixed(2)} US cents each`}{figures.seconds > 0 && "."}
            </p>
            {figures.reasons.length > 0 && (
              <p className="mt-1.5 text-fg-2">The {figures.failed === 1 ? "one that didn’t" : `${figures.failed} that didn’t`}: {figures.reasons.map(({ reason, count: n }) => `${reason.short}${figures.failed > 1 ? ` (${n})` : ""}`).join(", ")}.</p>
            )}
          </>
        )}
        {!off && <p className="mt-1.5 text-fg-2">Students get {limits.importsPerDay} a day each, and it stops at {dollars(capCents)} a month. {dollars(spendCents)} is spent so far.</p>}
      </div>
      {runs.length === 0 ? (
        <EmptyState title="No imports yet" className="pt-0">When a student sends a screenshot of their timetable, how it went shows up here. Never the picture: that isn’t kept.</EmptyState>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <Segmented label="Show" size="sm" value={show} onChange={(value) => { setShow(value); setCount(25); }} options={[{ value: "all", label: "All" }, { value: "failed", label: "Failed" }]} />
            <Button size="sm" variant="ghost" href="/admin/settings" className="-mr-3">Change the limits</Button>
          </div>
          <div aria-hidden className={cx("hidden gap-x-6 border-b border-line pb-2 text-small font-medium text-fg-3 sm:grid", COLUMNS)}><span>Who</span><span>How it went</span><span>When</span><span className="text-right max-lg:hidden">Took</span><span className="text-right">Cost (US)</span></div>
          {shown.length ? <ul className="max-sm:border-t max-sm:border-line">{shown.slice(0, count).map((run) => <Run key={run.id} run={run} clock24={clock24} />)}</ul> : <p className="py-5 text-fg-2">None of the last {figures.count} failed.</p>}
          {shown.length > count && <Button className="mt-5" onClick={() => setCount(count + 50)}>Show more</Button>}
          {shown.length <= count && runs.length >= 100 && <p className="mt-4 text-small text-fg-3">That’s the latest 100.</p>}
        </>
      )}
    </>
  );
};

/** How reading screenshots is going: whether they work, what they cost, and why any didn't. */
export const ImportsScreen = () => {
  const parts = [useResource(imports), useResource(settings), useResource(overview)];
  const month = parts[2].data as { imports: { thisMonth: number } } | null;
  return (
    <>
      <PageHeader className="mb-6 max-md:mb-4" title="Imports" subtitle={month ? `${plural(month.imports.thisMonth, "screenshot")} this month` : " "} />
      <Loaded parts={parts} retry={() => void Promise.all([imports.refresh(), settings.refresh(), overview.refresh()])} skeleton={<div className="grid gap-3"><Skeleton className="h-16 max-w-[40rem]" /><Skeleton className="mt-4 h-96" /></div>}>
        <Contents />
      </Loaded>
    </>
  );
};
