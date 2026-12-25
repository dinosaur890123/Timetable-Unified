"use client";

import { ChevronDown } from "lucide-react";
import { cloneElement, useId, type InputHTMLAttributes, type ReactElement, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cx } from "./cx";

/** Joins a label, a hint and an error to one control. */
export const Field = ({ label, hint, error, hideLabel, className, children }: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  /** Keeps the label for screen readers when something nearby already says it. */
  hideLabel?: boolean;
  className?: string;
  children: ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>;
}) => {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cx("grid gap-1.5", className)}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-small font-medium text-fg"}>{label}</label>
      {cloneElement(children, { id, "aria-describedby": described, "aria-invalid": error ? true : undefined })}
      {hint && <p id={`${id}-hint`} className="text-small text-fg-3">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-small text-danger">{error}</p>}
    </div>
  );
};

/** Full width unless it's been given one. */
const wide = (className?: string) => (/(?:^|[\s:])w-/.test(className ?? "") ? "" : "w-full");
const BOX =
  "rounded-control border border-edge bg-raised text-fg placeholder:text-fg-3 transition-colors duration-150 hover:border-fg-3 " +
  "focus-visible:border-accent-ink focus-visible:outline-offset-0 aria-invalid:border-danger disabled:opacity-45 text-body max-md:text-base";

export const Input = ({ className, ref, ...rest }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) => (
  <input ref={ref} type="text" {...rest} className={cx(BOX, wide(className), "h-10 px-3 pointer-coarse:h-11", className)} />
);

export const Textarea = ({ className, ref, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) => (
  <textarea ref={ref} rows={3} {...rest} className={cx(BOX, wide(className), "field-sizing-content min-h-20 resize-y px-3 py-2", className)} />
);

/** The browser's own select, which is better than anything we'd build on a phone. */
export const Select = ({ className, children, ref, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) => (
  <span className={cx("relative block", className)}>
    <select ref={ref} {...rest} className={cx(BOX, "h-10 w-full appearance-none truncate pr-9 pl-3 pointer-coarse:h-11")}>{children}</select>
    <ChevronDown size={16} aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-fg-3" />
  </span>
);
