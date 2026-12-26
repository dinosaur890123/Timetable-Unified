"use client";

import { Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { MAX } from "@/lib/client/import/editor";
import { matchSubjects } from "@/lib/client/import/subjects";
import type { Subject } from "@/lib/timetable/types";
import { cx } from "../ui/cx";
import { Input } from "../ui/Field";
import { TOUCH_ONLY } from "../ui/useMedia";
import { useYear } from "./use-year";

/** Choose a subject by pressing it, or by typing the start of its name and pressing Enter. Typing a new one makes it. */
export const SubjectChips = ({ subjects, hidden = [], value, onChoose, typed = "", focus = Boolean(typed), label = "Subject", hideLabel, placeholder, quiet }: {
  subjects: Subject[];
  /** Ones they have already, which aren't worth offering again. */
  hidden?: Subject[];
  value: string | null;
  onChoose: (name: string) => void;
  /** What they've already typed on the grid. */
  typed?: string;
  /** Ready to type in as soon as it's there. Not on a touch screen, where the keyboard would cover the subjects. */
  focus?: boolean;
  placeholder?: string;
  /** Nothing's offered until they type. */
  quiet?: boolean;
  label?: string;
  hideLabel?: boolean;
}) => {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(typed);
  const [at, setAt] = useState(0);
  useEffect(() => { if (focus && (typed || !window.matchMedia(TOUCH_ONLY).matches)) input.current?.focus(); }, [focus, typed]);
  const options = matchSubjects(text, subjects, useYear()).filter((o) => (!quiet || text.trim()) && !hidden.some((h) => h.name === o.name));
  const active = text.trim() ? Math.min(at, options.length - 1) : -1;
  const choose = (name: string) => { setText(""); setAt(0); onChoose(name); };
  return (
    <div className="grid grid-cols-1 gap-2">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-small font-medium"}>{label}</label>
      <Input
        ref={input} id={id} value={text} maxLength={MAX.name} placeholder={placeholder ?? (subjects.length ? "Find or add a subject" : "Type a subject")} autoComplete="off" autoCapitalize="words" enterKeyHint="done" spellCheck={false}
        role="combobox" aria-expanded={options.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
        onChange={(e) => { setText(e.target.value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && text.trim()) { e.preventDefault(); e.stopPropagation(); choose(options[active]?.name ?? text); }
          else if (e.key === "ArrowDown" && text.trim()) { e.preventDefault(); setAt(Math.min(at + 1, options.length - 1)); }
          else if (e.key === "ArrowUp" && text.trim()) { e.preventDefault(); setAt(Math.max(at - 1, 0)); }
          else if (e.key === "Escape" && text) { e.preventDefault(); e.stopPropagation(); setText(""); }
        }}
      />
      <div id={`${id}-list`} role="listbox" aria-label="Subjects" className={cx("chips", !options.length && "hidden!")}>
        {options.map((option, i) => (
          <button
            key={option.name} type="button" role="option" id={`${id}-${i}`} tabIndex={-1} aria-selected={option.subject ? option.subject.id === value : false} data-subject={option.subject?.colour}
            onClick={() => choose(option.name)}
            className={cx("chip", !option.subject && "chip--new", i === active && "chip--at", option.subject && option.subject.id === value && "chip--on")}
          >
            {!option.subject && <Plus size={13} aria-hidden className="shrink-0" />}
            <span className="truncate">{option.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
