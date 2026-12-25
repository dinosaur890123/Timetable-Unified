"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { OVERLAY_EVENT } from "./Modal";
import "./overlay.css";

type Toast = { id: number; message: string; action?: { label: string; run: () => void }; tone?: "danger"; lasts: number; leaving?: boolean };

let toasts: Toast[] = [];
let nextId = 1;
const NONE: Toast[] = [];
const listeners = new Set<() => void>();
const set = (next: Toast[]) => { toasts = next; listeners.forEach((tell) => tell()); };

const dismiss = (id: number) => {
  if (!toasts.some((t) => t.id === id && !t.leaving)) return;
  set(toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
  setTimeout(() => set(toasts.filter((t) => t.id !== id)), 150);
};

/** Says one thing for six seconds. `toast("Task deleted", { action: { label: "Undo", run } })` */
export const toast = (message: string, options: { action?: Toast["action"]; tone?: "danger"; lasts?: number } = {}) => {
  const id = nextId++;
  // Saying the same thing twice in a row just says it again.
  set([...toasts.filter((t) => t.message !== message).slice(-2), { id, message, lasts: 6000, ...options }]);
  return () => dismiss(id);
};

const Item = ({ toast: t }: { toast: Toast }) => {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => dismiss(t.id), t.lasts);
    return () => clearTimeout(timer);
  }, [held, t.id, t.lasts]);
  return (
    <div
      className="toast flex min-h-11 max-w-full items-center gap-1 rounded-block bg-raised py-1.5 pr-1.5 pl-4 font-medium shadow-float"
      data-leaving={t.leaving ? "" : undefined}
      onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
    >
      <span className={t.tone === "danger" ? "py-1 pr-2.5 text-danger" : "py-1 pr-2.5"}>{t.message}</span>
      {t.action && (
        <button type="button" onClick={() => { t.action?.run(); dismiss(t.id); }} className="press hit h-8 shrink-0 rounded-lg px-3 text-accent-ink hover:bg-wash">{t.action.label}</button>
      )}
    </div>
  );
};

/** Where toasts appear. In the shell already. If a dialog's open they go inside it, where they can still be pressed. */
export const Toaster = () => {
  const current = useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => toasts, () => NONE);
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => {
    const find = () => setHost([...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body);
    find();
    window.addEventListener(OVERLAY_EVENT, find);
    return () => window.removeEventListener(OVERLAY_EVENT, find);
  }, []);
  if (!host) return null;
  return createPortal(<div className="toasts" role="status" aria-live="polite">{current.map((t) => <Item key={t.id} toast={t} />)}</div>, host);
};
