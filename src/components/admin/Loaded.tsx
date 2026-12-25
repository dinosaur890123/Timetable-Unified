"use client";

import type { ReactNode } from "react";
import type { ApiError } from "@/lib/client/api";
import { useClock24 } from "@/lib/client/app";
import { sayTime } from "@/lib/client/format";
import { sydneyTime } from "@/lib/timetable/time";
import { Button } from "../ui/Button";
import { EmptyState, Notice } from "../ui/Page";

type Part = { data: unknown; error: ApiError | null; loading: boolean; at: number | null };

/** When something couldn't be fetched, and what was there before (if anything) is still being shown. */
const Behind = ({ part, retry }: { part: Part; retry: () => void }) => {
  const clock24 = useClock24();
  const offline = part.error?.code === "offline";
  return (
    <Notice tone="warn" className="mb-6" action={<Button size="sm" onClick={retry} busy={part.loading}>Try again</Button>}>
      {offline ? "You’re offline." : part.error?.message} {part.at !== null && `This is from ${sayTime(Math.floor(sydneyTime(new Date(part.at)).minutes), clock24)}.`}
    </Notice>
  );
};

/** Shows a page once everything it needs has arrived. Before that a skeleton, or what went wrong and a way to try again. */
export const Loaded = ({ parts, retry, skeleton, children }: { parts: Part[]; retry: () => void; skeleton: ReactNode; children: ReactNode }) => {
  const missing = parts.filter((p) => p.data === null);
  const failed = missing.find((p) => p.error);
  if (failed) {
    const offline = failed.error?.code === "offline";
    return (
      <EmptyState title={offline ? "You’re offline" : "That didn’t load"} action={<Button variant="primary" onClick={retry} busy={failed.loading}>Try again</Button>}>
        {offline ? "The admin pages need a connection. Nothing about other people is kept on this device." : failed.error?.message}
      </EmptyState>
    );
  }
  if (missing.length) return <div aria-busy="true"><span className="sr-only" role="status">Loading</span><div aria-hidden>{skeleton}</div></div>;
  const old = parts.find((p) => p.error);
  return <>{old && <Behind part={old} retry={retry} />}{children}</>;
};
