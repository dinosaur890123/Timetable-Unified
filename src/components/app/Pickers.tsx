"use client";

import type { Subject } from "@/lib/timetable/types";
import { SUBJECT_PALETTE } from "@/lib/client/palette";
import { useId } from "react";
import { cx } from "../ui/cx";

/** The twelve colours. */
export const ColourPicker = ({ value, onChange, label = "Colour", className }: { value: number; onChange: (colour: number) => void; label?: string; className?: string }) => {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cx("grid grid-cols-[repeat(auto-fill,2.75rem)] gap-1", className)}>
      {SUBJECT_PALETTE.map((colour, i) => (
        <label key={colour.name} data-subject={i} className="group relative grid size-11 cursor-pointer place-items-center rounded-control has-focus-visible:outline-2 has-focus-visible:outline-accent-ink" data-tip={colour.name}>
          <input type="radio" name={name} value={i} checked={i === value} onChange={() => onChange(i)} aria-label={colour.name} className="absolute inset-0 cursor-pointer opacity-0" />
          <span aria-hidden className={cx("pointer-events-none grid size-8 place-items-center rounded-[0.5625rem] bg-fill text-ink transition-shadow duration-150", i === value ? "shadow-[0_0_0_2px_var(--raised),0_0_0_4px_var(--ink)]" : "group-hover:shadow-[0_0_0_2px_var(--solid)]")}>
            <span className="size-2.5 rounded-full bg-solid" />
          </span>
        </label>
      ))}
    </div>
  );
};

/** Options for a `Select` that chooses a subject. */
export const SubjectOptions = ({ subjects, none }: { subjects: Subject[]; none?: string }) => (
  <>
    {none !== undefined && <option value="">{none}</option>}
    {[...subjects].sort((a, b) => a.name.localeCompare(b.name)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
  </>
);
