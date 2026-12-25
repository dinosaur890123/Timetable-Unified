"use client";

import { ArrowRight, Calendar, CircleCheckBig, CornerDownLeft, ImageUp, Keyboard, LogOut, MessageSquare, Plus, Search, SunMoon, X, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { addTask, patchPrefs, removeTask, useAppState, useBundle, useClock24, useDayContext } from "@/lib/client/app";
import { useMinute, useToday } from "@/lib/client/clock";
import { relativeDay } from "@/lib/client/format";
import { search, type Result } from "@/lib/client/search";
import { resolveTheme } from "@/lib/client/theme-script";
import { cx } from "../ui/cx";
import { IconButton } from "../ui/IconButton";
import { Modal } from "../ui/Modal";
import { toast } from "../ui/Toast";
import { TOUCH_ONLY, useMedia } from "../ui/useMedia";
import { openQuickAdd } from "./quick-add-state";
import { leave, PLACES } from "./Shell";
import { SubjectDot } from "./SubjectTile";
import { backToNow, goToDay, openSubject, setUi, useUi } from "./ui-state";

const DOES: Record<string, LucideIcon> = { add: Plus, theme: SunMoon, feedback: MessageSquare, shortcuts: Keyboard, "sign-out": LogOut };

const iconFor = (result: Result): ReactNode => {
  if (result.colour !== undefined) return <SubjectDot colour={result.colour} className="mx-1 size-2.5" />;
  const props = { size: 17, strokeWidth: 1.8, "aria-hidden": true } as const;
  switch (result.kind) {
    case "page": {
      const place = PLACES.find((p) => p.href === result.href);
      return place ? <place.icon {...props} /> : result.href === "/import" ? <ImageUp {...props} /> : <ArrowRight {...props} />;
    }
    case "add-task": return <Plus {...props} />;
    case "task": return <CircleCheckBig {...props} />;
    case "day":
    case "lesson": return <Calendar {...props} />;
    default: {
      const Icon = result.kind === "action" ? DOES[result.action] : undefined;
      return Icon ? <Icon {...props} /> : <ArrowRight {...props} />;
    }
  }
};

const Box = ({ start, close }: { start: string; close: () => void }) => {
  const router = useRouter();
  const context = useDayContext();
  const { tasks, user } = useBundle();
  const { waiting } = useAppState();
  const clock24 = useClock24();
  const date = useToday();
  const minutes = useMinute();
  const [query, setQuery] = useState(start);
  const [at, setAt] = useState(0);
  const typed = useDeferredValue(query);
  const list = useRef<HTMLDivElement>(null);
  const touch = useMedia(TOUCH_ONLY);
  const dark = resolveTheme(user.prefs.theme) === "dark";

  const groups = useMemo(() => search(typed, {
    context, tasks, clock24, now: { date, minutes },
    places: [...PLACES.map((p) => ({ href: p.href, label: p.label })), { href: "/import", label: "Add a timetable", words: "import screenshot upload week replace edit" }, ...(user.role === "admin" ? [{ href: "/admin", label: "Admin" }] : [])],
    actions: [
      { id: "add", label: "Add a task", words: "new homework todo" },
      { id: "theme", label: dark ? "Use the light theme" : "Use the dark theme", words: "dark light theme mode appearance" },
      { id: "feedback", label: "Send feedback", words: "problem idea bug report" },
      ...(touch ? [] : [{ id: "shortcuts", label: "Keyboard shortcuts", words: "keys help" }]),
      { id: "sign-out", label: "Sign out", words: "log out leave" },
    ],
  }), [typed, context, tasks, clock24, date, minutes, user.role, dark, touch]);
  const flat = groups.flatMap((g) => g.results);
  const chosen = Math.min(at, flat.length - 1);

  const run = (result: Result | undefined) => {
    if (!result) return;
    close();
    switch (result.kind) {
      case "page":
        if (result.href === "/today") backToNow();
        return router.push(result.href);
      case "day":
      case "lesson":
        if (result.date === date) backToNow();
        else goToDay(result.date, date);
        return router.push("/today");
      case "subject":
        return openSubject(result.subjectId);
      case "task":
        return router.push("/tasks");
      case "add-task": {
        const { title, subject, due, dueSlotId } = result.parsed;
        const made = addTask({ title, subjectId: subject?.id ?? null, due, dueSlotId });
        return void toast(due ? `Added for ${relativeDay(due, date).replace(/^T/, "t")}` : "Task added", { action: { label: "Undo", run: () => removeTask(made) } });
      }
      case "action":
        if (result.action === "add") return openQuickAdd();
        if (result.action === "theme") return patchPrefs({ theme: dark ? "light" : "dark" });
        if (result.action === "feedback") return setUi({ feedback: true });
        if (result.action === "shortcuts") return setUi({ shortcuts: true });
        if (result.action === "sign-out") return void leave(waiting);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && flat.length) {
      event.preventDefault();
      const next = (chosen + step + flat.length) % flat.length;
      setAt(next);
      list.current?.querySelector(`#result-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      run(flat[chosen]);
    }
  };

  return (
    <div className="flex max-h-[inherit] flex-col" onKeyDown={onKeyDown}>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search size={18} aria-hidden className="shrink-0 text-fg-3" />
        <input
          data-autofocus value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }} placeholder="Search, or “what’s on Thursday”"
          role="combobox" aria-expanded aria-controls="results" aria-activedescendant={flat.length ? `result-${chosen}` : undefined} aria-label="Search" aria-autocomplete="list"
          autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
          className="h-14 min-w-0 flex-1 bg-transparent text-lead outline-none placeholder:text-fg-3"
        />
        <IconButton label="Close" onClick={close} className="-mr-2 md:hidden"><X size={18} /></IconButton>
      </div>
      <div ref={list} id="results" role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        {groups.map((group, g) => (
          <div key={group.title} role="group" aria-label={group.title} className="not-first:mt-1.5">
            <div aria-hidden className="px-3 pt-2 pb-1 text-micro font-medium text-fg-3">{group.title}</div>
            {group.results.map((result, i) => {
              const mine = groups.slice(0, g).reduce((n, before) => n + before.results.length, i);
              return (
                <div
                  key={result.id} id={`result-${mine}`} role="option" aria-selected={mine === chosen}
                  onPointerMove={() => { if (mine !== at) setAt(mine); }} onClick={() => run(result)}
                  className={cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-3 py-1.5", mine === chosen && "bg-wash-2")}
                >
                  <span className="grid w-5 shrink-0 place-items-center text-fg-3">{iconFor(result)}</span>
                  <span className="max-w-[55%] shrink-0 truncate font-medium">{result.label}</span>
                  {result.detail && <span className="min-w-0 flex-1 truncate text-small text-fg-3 tabular-nums">{result.detail}</span>}
                  {mine === chosen && <CornerDownLeft size={14} aria-hidden className="ml-auto shrink-0 text-fg-3 max-md:hidden" />}
                </div>
              );
            })}
          </div>
        ))}
        {!flat.length && <p className="px-3 py-6 text-fg-2">Nothing matches “{typed}”.</p>}
      </div>
    </div>
  );
};

/** Ctrl or Cmd K, which the shell listens for. */
export const Palette = () => {
  const state = useUi("palette");
  const close = () => setUi({ palette: false });
  return (
    <Modal open={state !== false} onClose={close} kind="palette" label="Search">
      <Box start={state === false ? "" : state.query} close={close} />
    </Modal>
  );
};
