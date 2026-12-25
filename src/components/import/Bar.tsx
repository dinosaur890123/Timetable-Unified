"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "../ui/cx";
import { IconButton } from "../ui/IconButton";

/** The heading of a step that's just begun takes the keyboard, if what had it has gone, so nobody's left at the top of the page wondering. */
export const useArrive = () => {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (document.activeElement === document.body || !document.activeElement) heading.current?.focus({ preventScroll: true }); }, []);
  return heading;
};

/** The top of every step: a way out on the left, what this is, and what you can do on the right. */
export const Bar = ({ title, detail, onClose, closeLabel = "Close", children, className }: {
  title?: ReactNode; detail?: ReactNode; onClose: () => void; closeLabel?: string; children?: ReactNode; className?: string;
}) => {
  const heading = useArrive();
  return (
    <header className={cx("bar", className)}>
      <IconButton label={closeLabel} onClick={onClose} className="-ml-2.5"><X size={20} /></IconButton>
      <div className="min-w-0 flex-1">
        {title && <h1 ref={heading} tabIndex={-1} className="line-clamp-2 text-heading font-semibold outline-none">{title}</h1>}
        {detail && <p className="line-clamp-2 text-small text-fg-2">{detail}</p>}
      </div>
      {children}
    </header>
  );
};
