import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cx } from "./cx";

/** The top of every page: its name, one line under it, and what you can do on the right. */
export const PageHeader = ({ title, subtitle, actions, className }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; className?: string }) => (
  <header className={cx("flex items-start justify-between gap-4", className)}>
    <div className="min-w-0">
      <h1 className="text-title font-semibold text-balance break-words max-md:text-[1.875rem] max-md:leading-9">{title}</h1>
      {subtitle && <p className="mt-1 text-fg-2 tabular-nums">{subtitle}</p>}
    </div>
    {actions && <div className="flex shrink-0 items-center gap-1.5 pt-1">{actions}</div>}
  </header>
);

/** A titled part of a page. On wide screens the title sits to the left of what it's about. */
export const Section = ({ title, description, children, className }: { title: string; description?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx("grid gap-x-12 gap-y-4 border-t border-line py-8 max-md:py-6 xl:grid-cols-[13rem_minmax(0,1fr)]", className)}>
    <div>
      <h2 className="text-lead font-semibold">{title}</h2>
      {description && <p className="mt-1 text-small text-pretty text-fg-3">{description}</p>}
    </div>
    <div className="min-w-0 max-w-[40rem]">{children}</div>
  </section>
);

/** One setting: what it is on the left, the control on the right. Stack them inside a Section. */
export const Row = ({ label, hint, htmlFor, children, stack }: { label: ReactNode; hint?: ReactNode; htmlFor?: string; children?: ReactNode; /** Puts a wide control on its own line. */ stack?: boolean }) => (
  <div className={cx("flex min-h-12 gap-x-6 gap-y-3 py-3 not-first:border-t not-first:border-line first:pt-0 last:pb-0", stack ? "flex-col" : "flex-wrap items-center justify-between")}>
    <div className="min-w-0 flex-[1_1_9rem]">
      {htmlFor ? <label htmlFor={htmlFor} className="font-medium">{label}</label> : <div className="font-medium">{label}</div>}
      {hint && <div className="mt-0.5 text-small text-pretty text-fg-3">{hint}</div>}
    </div>
    {children && <div className={stack ? "min-w-0" : "shrink-0"}>{children}</div>}
  </div>
);

/** A sentence the page needs to say, with something to do about it. A dot for the tone, no box. */
export const Notice = ({ tone = "info", children, action, className }: { tone?: "info" | "warn" | "danger"; children: ReactNode; action?: ReactNode; className?: string }) => (
  <div className={cx("flex flex-wrap items-center gap-x-4 gap-y-3", className)}>
    <p className="flex min-w-0 flex-[1_1_16rem] gap-2.5 text-pretty text-fg-2">
      <span aria-hidden className={cx("mt-[0.4375rem] size-2 shrink-0 rounded-full", { info: "bg-accent", warn: "bg-warn", danger: "bg-danger" }[tone])} />
      <span className="min-w-0">{children}</span>
    </p>
    {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
  </div>
);

/** What goes here, and the one thing to do about it. */
export const EmptyState = ({ title, children, action, art, className }: { title: string; children?: ReactNode; action?: ReactNode; art?: ReactNode; className?: string }) => (
  <div className={cx("grid max-w-md justify-items-start gap-2 py-10", className)}>
    {art && <div className="mb-3">{art}</div>}
    <h2 className="text-heading font-semibold text-balance">{title}</h2>
    {children && <div className="text-pretty text-fg-2">{children}</div>}
    {action && <div className="mt-3 flex flex-wrap gap-2">{action}</div>}
  </div>
);

/** The shape of something that's on its way. Make it the same size. */
export const Skeleton = ({ className }: { className?: string }) => <span aria-hidden className={cx("skeleton block rounded-chip bg-wash-2", className)} />;

/** Rows of facts. Scrolls sideways inside itself when it has to. */
export const Table = ({ label, children, className }: { label: string; children: ReactNode; className?: string }) => (
  <div className={cx("overflow-x-auto overscroll-x-contain", className)} role="region" aria-label={label} tabIndex={0}>
    <table className="w-full border-collapse text-left tabular-nums">{children}</table>
  </div>
);
export const Th = ({ number, className, ...rest }: ThHTMLAttributes<HTMLTableCellElement> & { number?: boolean }) => (
  <th scope="col" {...rest} className={cx("border-b border-line py-2 pr-6 text-small font-medium whitespace-nowrap text-fg-3 last:pr-0", number && "text-right", className)} />
);
export const Td = ({ number, className, ...rest }: TdHTMLAttributes<HTMLTableCellElement> & { number?: boolean }) => (
  <td {...rest} className={cx("border-b border-line py-3 pr-6 align-top last:pr-0", number && "text-right", className)} />
);
