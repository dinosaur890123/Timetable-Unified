"use client";

import { useEffect, useRef, useState } from "react";

/** Gives any element a tooltip: `<button {...tip("Next day", "→")}>`. It only repeats a name that's already on the element. */
export const tip = (label: string, keys?: string) => ({ "data-tip": label, "data-tip-keys": keys });

type Shown = { el: HTMLElement; label: string; keys?: string };

/** One tooltip for the whole app. In the shell already. */
export const TooltipHost = () => {
  const [shown, setShown] = useState<Shown | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let warm = 0;
    const find = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>("[data-tip]") : null);
    const show = (el: HTMLElement) => setShown({ el, label: el.dataset.tip ?? "", keys: el.dataset.tipKeys });
    const hide = () => {
      clearTimeout(timer);
      setShown((s) => { if (s) warm = performance.now(); return null; });
    };
    const over = (event: PointerEvent) => {
      const el = event.pointerType === "mouse" ? find(event.target) : null;
      clearTimeout(timer);
      if (!el) return hide();
      // The first one waits. After that you're clearly looking around, so the rest are immediate.
      timer = setTimeout(() => show(el), performance.now() - warm < 400 ? 0 : 550);
    };
    const focus = (event: FocusEvent) => {
      const el = find(event.target);
      if (el?.matches(":focus-visible")) show(el);
    };
    const press = (event: Event) => { if (!(event instanceof KeyboardEvent) || event.key === "Escape" || event.key === "Enter" || event.key === " ") hide(); };
    document.addEventListener("pointerover", over);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", press, true);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", press, true);
      window.removeEventListener("scroll", hide, { capture: true });
    };
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!shown || !el) return;
    if ("showPopover" in el && !el.matches(":popover-open")) el.showPopover();
    const at = shown.el.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = el;
    // Beside something at the left edge (the rail), otherwise under it, or over it if there's no room.
    const beside = shown.el.dataset.tipSide === "right";
    const below = at.bottom + h + 14 < window.innerHeight;
    const left = beside ? at.right + 10 : at.left + at.width / 2 - w / 2;
    el.style.left = `${Math.max(8, Math.min(left, window.innerWidth - w - 8))}px`;
    el.style.top = `${beside ? at.top + at.height / 2 - h / 2 : below ? at.bottom + 8 : at.top - h - 8}px`;
  }, [shown]);

  if (!shown) return null;
  return (
    <div ref={box} popover="manual" aria-hidden className="tip" key={shown.label}>
      {shown.label}
      {shown.keys && <span className="opacity-60">{shown.keys}</span>}
    </div>
  );
};
