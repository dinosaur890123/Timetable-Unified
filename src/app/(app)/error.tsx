"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Page";

const TRIED = "synchron:reloaded-for";

/** Something broke. If it's only that a new version is out and a file has moved, a reload fixes it without anyone needing to know. */
export default function AppError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
    if (!/chunk|dynamically imported|module script/i.test(`${error.name} ${error.message}`)) return;
    try {
      if (Date.now() - Number(sessionStorage.getItem(TRIED) ?? 0) < 30_000) return;
      sessionStorage.setItem(TRIED, String(Date.now()));
    } catch {
      return;
    }
    window.location.reload();
  }, [error]);
  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <EmptyState title="That didn’t work" action={<Button variant="primary" onClick={() => window.location.reload()}>Reload</Button>}>
        Something broke on this page. Your timetable and tasks are safe. If it keeps happening, tell us from Settings.
      </EmptyState>
    </main>
  );
}
