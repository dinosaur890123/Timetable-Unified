"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cx } from "./cx";
import { IconButton } from "./IconButton";
import "./overlay.css";

/** Remembers the last real value, so a sheet still has something in it while it closes. */
export const useLast = <T,>(value: T | null | undefined): T | null => {
  const [last, setLast] = useState<T | null>(value ?? null);
  if (value !== null && value !== undefined && value !== last) setLast(value);
  return value ?? last;
};

/** Fired when a dialog opens or closes, for anything that has to follow it into the browser's top layer. */
export const OVERLAY_EVENT = "synchron:overlay";
const announce = () => { window.dispatchEvent(new Event(OVERLAY_EVENT)); };

type ModalProps = {
  open: boolean;
  onClose: () => void;
  kind: "dialog" | "sheet" | "palette";
  labelledBy?: string;
  label?: string;
  role?: "dialog" | "alertdialog";
  width?: string;
  className?: string;
  children: ReactNode;
};

/** The shell every dialog and sheet shares. Use Dialog, Sheet or Confirm rather than this. */
export const Modal = ({ open, onClose, kind, labelledBy, label, role, width, className, children }: ModalProps) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      if (!el.open) {
        el.showModal();
        // React's own autoFocus happens while the dialog's still closed, when nothing in it can be focused.
        el.querySelector<HTMLElement>("[data-autofocus]")?.focus();
      }
      el.style.removeProperty("--pull");
      void el.offsetHeight; // so it moves from where it starts
      el.dataset.open = "";
      announce();
      return;
    }
    if (!el.open) return;
    // Closed straight away, so the page can be used again. It only looks as if it's still leaving (see overlay.css).
    delete el.dataset.open;
    el.close();
    announce();
    const timer = setTimeout(() => setThere(false), 260);
    return () => clearTimeout(timer);
  }, [open, there]);
  useEffect(() => announce, []);

  // Pulling a sheet down. It follows the finger, and a flick or a third of the way is enough to close it.
  const pull = useRef({ from: 0, at: 0, last: 0, speed: 0 });
  const onGrab = (event: ReactPointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pull.current = { from: event.clientY, at: performance.now(), last: event.clientY, speed: 0 };
    ref.current?.setAttribute("data-pulling", "");
  };
  const onPull = (event: ReactPointerEvent) => {
    const el = ref.current;
    if (!el?.hasAttribute("data-pulling")) return;
    const state = pull.current;
    const now = performance.now();
    state.speed = (event.clientY - state.last) / Math.max(1, now - state.at);
    Object.assign(state, { last: event.clientY, at: now });
    const by = event.clientY - state.from;
    el.style.setProperty("--pull", `${by > 0 ? by : by / 8}px`);
  };
  const onLetGo = () => {
    const el = ref.current;
    if (!el?.hasAttribute("data-pulling")) return;
    el.removeAttribute("data-pulling");
    void el.offsetHeight;
    if (pull.current.speed > 0.5 || pull.current.last - pull.current.from > el.offsetHeight / 3) close.current();
    else el.style.setProperty("--pull", "0px");
  };

  if (!there) return null;
  return (
    <dialog
      ref={ref}
      data-modal
      role={role}
      aria-label={label}
      aria-labelledby={labelledBy}
      className={cx("modal", `modal--${kind}`, className)}
      style={width ? ({ "--modal-width": width } as React.CSSProperties) : undefined}
      onCancel={(event) => { event.preventDefault(); close.current(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
        if (!inside && event.detail > 0) close.current();
      }}
    >
      {kind !== "palette" && <div className="modal__grip" aria-hidden onPointerDown={onGrab} onPointerMove={onPull} onPointerUp={onLetGo} onPointerCancel={onLetGo} />}
      {children}
    </dialog>
  );
};

type PanelProps = { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string };

const Head = ({ id, title, description, onClose }: { id: string; title: ReactNode; description?: ReactNode; onClose: () => void }) => (
  <header className="flex items-start gap-3 px-6 pt-6 pb-4 max-md:px-5 max-md:pt-7">
    <div className="grid min-w-0 flex-1 gap-1">
      <h2 id={id} className="text-heading font-semibold text-balance break-words">{title}</h2>
      {description && <div className="text-small text-fg-2">{description}</div>}
    </div>
    <IconButton label="Close" onClick={onClose} className="relative z-10 -mt-1.5 -mr-2"><X size={18} /></IconButton>
  </header>
);

/** For a decision or a short form. Comes up from the bottom on phones. */
export const Dialog = ({ open, onClose, title, description, children, footer, width, className }: PanelProps & { width?: string }) => {
  const id = useId();
  return (
    <Modal open={open} onClose={onClose} kind="dialog" labelledBy={id} width={width}>
      <div className="flex max-h-[inherit] flex-col">
        <Head id={id} title={title} description={description} onClose={onClose} />
        <div className={cx("min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 max-md:px-5", className)}>{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4 max-md:px-5">{footer}</footer>}
      </div>
    </Modal>
  );
};

/** For looking at one thing without leaving the page. */
export const Sheet = ({ open, onClose, title, description, children, footer, className }: PanelProps) => {
  const id = useId();
  return (
    <Modal open={open} onClose={onClose} kind="sheet" labelledBy={id}>
      <div className="flex max-h-[inherit] flex-col md:h-full">
        <Head id={id} title={title} description={description} onClose={onClose} />
        <div className={cx("min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 max-md:px-5", className)}>{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4 max-md:px-5">{footer}</footer>}
      </div>
    </Modal>
  );
};
