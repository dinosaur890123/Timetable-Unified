"use client";

import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "./cx";
import "./controls.css";

type Box = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "type" | "size"> & { onChange: (checked: boolean) => void };

/** A tick box. `label` is its name when there's no visible text beside it. `round` is for tasks. */
export const Checkbox = ({ onChange, label, round, className, ...rest }: Box & { label?: string; round?: boolean }) => (
  <span className={cx("hit inline-grid size-5 shrink-0 place-items-center", className)}>
    <input type="checkbox" {...rest} aria-label={label} onChange={(e) => onChange(e.target.checked)} className="absolute inset-1/2 z-10 size-11 -translate-1/2 cursor-pointer opacity-0" />
    <span aria-hidden className={cx("check__box grid size-5 place-items-center border-[1.5px] border-edge", round ? "rounded-full" : "rounded-chip")}>
      <svg viewBox="0 0 16 16" className="size-3.5 text-ground" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path className="check__tick" d="M3.4 8.4 6.6 11.6 12.6 4.8" />
      </svg>
    </span>
  </span>
);

/** On or off, straight away. */
export const Switch = ({ onChange, label, className, ...rest }: Box & { label?: string }) => (
  <span className={cx("hit relative inline-block h-6 w-[2.625rem] shrink-0", className)}>
    <input type="checkbox" role="switch" {...rest} aria-label={label} onChange={(e) => onChange(e.target.checked)} className="absolute -inset-2.5 z-10 cursor-pointer opacity-0 disabled:cursor-not-allowed" />
    <span aria-hidden className="switch__track block size-full rounded-full bg-edge">
      <span className="switch__knob absolute top-[3px] left-[3px] block size-[1.125rem] rounded-full bg-ground" />
    </span>
  </span>
);

export type Option<T extends string> = { value: T; label: ReactNode; /** Read out instead of the label. */ name?: string; hint?: ReactNode; disabled?: boolean };

/** Two to four short options, one always chosen. */
export const Segmented = <T extends string>({ label, value, options, onChange, className, size = "md" }: {
  label: string; value: T; options: Option<T>[]; onChange: (value: T) => void; className?: string; size?: "sm" | "md";
}) => {
  const name = useId();
  const index = options.findIndex((o) => o.value === value);
  return (
    <div role="radiogroup" aria-label={label} className={cx("relative grid auto-cols-fr grid-flow-col rounded-control bg-wash-2 p-[3px]", className)}>
      {index >= 0 && (
        <span aria-hidden className="pointer-events-none absolute inset-[3px] grid auto-cols-fr grid-flow-col">
          <span className="segmented__pill rounded-[0.4375rem] bg-thumb shadow-[0_1px_2px_rgb(0_0_0/0.14)]" style={{ translate: `${index * 100}%` }} />
          {options.slice(1).map((o) => <span key={o.value} />)}
        </span>
      )}
      {options.map((option) => (
        <label key={option.value} className={cx("relative grid cursor-pointer place-items-center rounded-[0.4375rem] text-center font-medium transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-accent-ink", size === "sm" ? "h-7 px-2.5 text-small pointer-coarse:h-9" : "h-8.5 px-3.5 text-body pointer-coarse:h-10", option.value === value ? "text-fg" : "text-fg-2 hover:text-fg")}>
          <input type="radio" name={name} value={option.value} checked={option.value === value} disabled={option.disabled} aria-label={option.name} onChange={() => onChange(option.value)} className="absolute inset-0 cursor-pointer opacity-0" />
          <span className="pointer-events-none flex items-center gap-1.5">{option.label}</span>
        </label>
      ))}
    </div>
  );
};

/** A few options that need a line of explanation each. */
export const Choice = <T extends string>({ label, value, options, onChange, className }: {
  label: string; value: T | null; options: Option<T>[]; onChange: (value: T) => void; className?: string;
}) => {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cx("grid gap-2", className)}>
      {options.map((option) => (
        <label
          key={option.value}
          className={cx(
            "relative flex min-h-12 items-center gap-3 rounded-block border px-4 py-3 transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-ink",
            option.disabled ? "cursor-not-allowed border-line text-fg-3" : option.value === value ? "cursor-pointer border-accent bg-wash" : "cursor-pointer border-line hover:bg-wash",
          )}
        >
          <input type="radio" name={name} value={option.value} checked={option.value === value} disabled={option.disabled} onChange={() => onChange(option.value)} className="peer absolute inset-0 cursor-[inherit] opacity-0" />
          <span className="grid flex-1 gap-0.5">
            <span className="font-medium">{option.label}</span>
            {option.hint && <span className="text-small text-fg-3">{option.hint}</span>}
          </span>
          {!option.disabled && (
            <span aria-hidden className={cx("grid size-5 place-items-center rounded-full border-[1.5px] transition-colors duration-150", option.value === value ? "border-accent" : "border-edge")}>
              <span className={cx("size-2.5 rounded-full bg-accent transition-[scale] duration-200", option.value === value ? "scale-100" : "scale-0")} />
            </span>
          )}
        </label>
      ))}
    </div>
  );
};
