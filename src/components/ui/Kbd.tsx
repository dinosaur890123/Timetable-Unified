import type { ReactNode } from "react";
import { cx } from "./cx";

export const Kbd = ({ children, className }: { children: ReactNode; className?: string }) => (
  <kbd className={cx("inline-grid h-5 min-w-5 place-items-center rounded-[0.3125rem] bg-wash-2 px-1.5 font-sans text-micro font-medium text-fg-2", className)}>{children}</kbd>
);

/** One short word about a thing: Admin, Off, Paused. */
export const Tag = ({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "ok" | "warn" | "danger" }) => (
  <span className={cx("inline-flex h-5 items-center rounded-chip bg-wash-2 px-1.5 text-micro font-medium", { plain: "text-fg-2", ok: "text-ok", warn: "text-warn", danger: "text-danger" }[tone])}>{children}</span>
);
