"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Button } from "./Button";
import { Dialog, useLast } from "./Modal";

type Question = { title: string; body: ReactNode; action: string; cancel?: string; danger?: boolean };
type Asked = Question & { answer: (yes: boolean) => void };

let asked: Asked | null = null;
const listeners = new Set<() => void>();
const set = (next: Asked | null) => { asked = next; listeners.forEach((tell) => tell()); };

/** `if (await confirm({ title: "Remove week B?", body: "…", action: "Remove week B", danger: true }))` */
export const confirm = (question: Question) =>
  new Promise<boolean>((resolve) => {
    asked?.answer(false);
    set({ ...question, answer: (yes) => { set(null); resolve(yes); } });
  });

/** Shows whatever `confirm()` asks. In the app shell already. */
export const ConfirmHost = () => {
  const current = useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => asked, () => null);
  const shown = useLast(current);
  return (
    <Dialog
      open={Boolean(current)}
      onClose={() => current?.answer(false)}
      title={shown?.title ?? ""}
      footer={
        <>
          <Button onClick={() => current?.answer(false)}>{shown?.cancel ?? "Cancel"}</Button>
          <Button variant={shown?.danger ? "danger" : "primary"} onClick={() => current?.answer(true)}>{shown?.action}</Button>
        </>
      }
    >
      <div className="text-fg-2 text-pretty">{shown?.body}</div>
    </Dialog>
  );
};
