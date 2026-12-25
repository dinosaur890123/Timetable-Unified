"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { cx } from "./cx";
import { Kbd } from "./Kbd";
import "./overlay.css";

export type Placement = "bottom-start" | "bottom-end" | "top-start" | "top-end";
export type TriggerProps = { ref: Ref<HTMLButtonElement>; onClick: () => void; "aria-expanded": boolean; "aria-haspopup": "dialog" | "menu"; "aria-controls"?: string };

const canPop = () => typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

/** Puts a panel beside its trigger, on whichever side it fits. */
const place = (trigger: HTMLElement, panel: HTMLElement, placement: Placement, matchWidth: boolean) => {
  const at = trigger.getBoundingClientRect();
  if (matchWidth) panel.style.minWidth = `${at.width}px`;
  const { offsetWidth: w, offsetHeight: h } = panel;
  const [side, align] = placement.split("-");
  const room = { bottom: window.innerHeight - at.bottom, top: at.top };
  const above = side === "top" ? room.top > h + 8 || room.top > room.bottom : room.bottom < h + 8 && room.top > room.bottom;
  const left = align === "start" ? at.left : at.right - w;
  panel.style.left = `${Math.max(8, Math.min(left, document.documentElement.clientWidth - w - 8))}px`;
  panel.style.top = `${Math.max(8, above ? at.top - h - 6 : at.bottom + 6)}px`;
  panel.style.setProperty("--rise", above ? "6px" : "-6px");
  panel.style.setProperty("--from", `${above ? "bottom" : "top"} ${align === "start" ? "left" : "right"}`);
};

type PopoverProps = {
  trigger: (props: TriggerProps) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  placement?: Placement;
  /** At least as wide as the trigger. */
  matchWidth?: boolean;
  label?: string;
  role?: "dialog" | "menu";
  className?: string;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  /** Runs once it's on screen. */
  onOpen?: (panel: HTMLDivElement) => void;
};

const Inside = ({ render, close }: { render: (close: () => void) => ReactNode; close: () => void }) => render(close);

/** A small panel attached to a button. Closes on Escape, on a press outside, and when focus leaves. */
export const Popover = ({ trigger, children, placement = "bottom-start", matchWidth = false, label, role = "dialog", className, onKeyDown, onOpen }: PopoverProps) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const opened = useRef(onOpen);
  useEffect(() => { opened.current = onOpen; });

  const close = useCallback(() => {
    if (panel.current?.contains(document.activeElement)) button.current?.focus();
    setOpen(false);
  }, []);

  useLayoutEffect(() => {
    const [el, from] = [panel.current, button.current];
    if (!open || !el || !from) return;
    if (canPop()) el.showPopover();
    place(from, el, placement, matchWidth);
    opened.current?.(el);
    const move = () => place(from, el, placement, matchWidth);
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!el.contains(target) && !from.contains(target)) setOpen(false);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    window.addEventListener("resize", move);
    window.addEventListener("scroll", move, { passive: true, capture: true });
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("resize", move);
      window.removeEventListener("scroll", move, { capture: true });
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open, placement, matchWidth, close]);

  return (
    <>
      {trigger({ ref: button, onClick: () => setOpen((o) => !o), "aria-expanded": open, "aria-haspopup": role, "aria-controls": open ? id : undefined })}
      {open && (
        <div ref={panel} id={id} popover={canPop() ? "manual" : undefined} role={role} aria-label={label} tabIndex={-1} onKeyDown={onKeyDown} className={cx("pop", className)}>
          {typeof children === "function" ? <Inside render={children} close={close} /> : children}
        </div>
      )}
    </>
  );
};

export type MenuItem = { label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; checked?: boolean; keys?: string; disabled?: boolean; /** Draws a line above it. */ apart?: boolean };

/** A list of actions. Arrow keys move, a letter jumps, Enter runs. */
export const Menu = ({ items, header, label, ...rest }: Omit<PopoverProps, "children" | "role" | "onKeyDown" | "onOpen"> & { items: MenuItem[]; header?: ReactNode; label: string }) => {
  const list = (panel: HTMLElement) => [...panel.querySelectorAll<HTMLElement>("[role^=menuitem]:not([aria-disabled=true])")];
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = list(event.currentTarget);
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => { event.preventDefault(); all.at(i % all.length)?.focus(); };
    if (event.key === "ArrowDown") go(at + 1);
    else if (event.key === "ArrowUp") go(at <= 0 ? -1 : at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(-1);
    else if (event.key.length === 1 && /\S/.test(event.key)) {
      const match = [...all.slice(at + 1), ...all.slice(0, at + 1)].find((el) => el.textContent?.toLowerCase().startsWith(event.key.toLowerCase()));
      match?.focus();
    }
  };
  return (
    <Popover {...rest} label={label} role="menu" onKeyDown={onKeyDown} onOpen={(panel) => (list(panel)[0] ?? panel).focus()} className={cx("min-w-52 p-1.5", rest.className)}>
      {(close) => (
        <>
          {header}
          {items.map((item) => (
            <div key={item.label} role="none">
              {item.apart && <div role="separator" className="mx-2 my-1.5 border-t border-line" />}
              <button
                type="button"
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked}
                aria-disabled={item.disabled || undefined}
                tabIndex={-1}
                onClick={() => { if (item.disabled) return; close(); item.onSelect(); }}
                className={cx(
                  "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left font-medium outline-none hover:bg-wash focus:bg-wash-2 pointer-coarse:h-11",
                  item.danger ? "text-danger" : "text-fg", item.disabled && "opacity-45",
                )}
              >
                {item.icon && <span className={item.danger ? undefined : "text-fg-2"}>{item.icon}</span>}
                <span className="flex-1 truncate">{item.label}</span>
                {item.checked && <span aria-hidden className="size-1.5 rounded-full bg-accent" />}
                {item.keys && <Kbd>{item.keys}</Kbd>}
              </button>
            </div>
          ))}
        </>
      )}
    </Popover>
  );
};
