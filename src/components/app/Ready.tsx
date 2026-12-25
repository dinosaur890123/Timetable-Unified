"use client";

import type { ReactNode } from "react";
import { store, useAppState } from "@/lib/client/app";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/Page";

/**
 * Shows a page once there's something to show it from. That's straight away for anyone who's been here before. `fallback` has to
 * take up the same space as the page.
 */
export const Ready = ({ fallback, children }: { fallback: ReactNode; children: ReactNode }) => {
  const { status, bundle, offline, message } = useAppState();
  if (bundle && bundle.user.yearGroup !== null) return children;
  if (status !== "failed") return fallback;
  return (
    <div className="wrap">
      <EmptyState title={offline ? "You’re offline" : "Synchron isn’t loading"} action={<Button variant="primary" onClick={() => void store.refresh()}>Try again</Button>}>
        {offline ? "Your timetable isn’t saved on this device yet. Once you’ve opened it here with a connection, it works without one." : message}
      </EmptyState>
    </div>
  );
};
