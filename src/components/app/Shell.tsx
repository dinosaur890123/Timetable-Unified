"use client";

import { CalendarDays, ChevronsUpDown, CircleCheckBig, Clock, Keyboard, LogOut, MessageSquare, Moon, Search, Settings2, ShieldCheck, Sun, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { patchPrefs, useAppState } from "@/lib/client/app";
import { signOut } from "@/lib/client/account";
import { useMinute, useToday } from "@/lib/client/clock";
import { nameOf, roomOf } from "@/lib/client/day";
import { duration, plural, sayRoom, sayTime } from "@/lib/client/format";
import { groupTasks } from "@/lib/client/tasks";
import { resolveTheme } from "@/lib/client/theme-script";
import { sydneyTime } from "@/lib/timetable/time";
import { DayMark } from "../ring/DayMark";
import { confirm } from "../ui/Confirm";
import { cx } from "../ui/cx";
import { Kbd } from "../ui/Kbd";
import { Menu } from "../ui/Popover";
import { toast } from "../ui/Toast";
import { useHotkeys } from "./hotkeys";
import { openQuickAdd } from "./quick-add-state";
import { SubjectDot } from "./SubjectTile";
import { backToNow, openPalette, setUi } from "./ui-state";
import { useDayArc, useLiveDay } from "./use-day";
import { useWindUp } from "./useWindUp";
import "./shell.css";

type Place = { href: string; label: string; icon: LucideIcon; key: string };
export const PLACES: Place[] = [
  { href: "/today", label: "Today", icon: Clock, key: "t" },
  { href: "/week", label: "Week", icon: CalendarDays, key: "w" },
  { href: "/tasks", label: "Tasks", icon: CircleCheckBig, key: "k" },
  { href: "/settings", label: "Settings", icon: Settings2, key: "s" },
];
const ADMIN: Place = { href: "/admin", label: "Admin", icon: ShieldCheck, key: "a" };

const useIsAdmin = () => useAppState().bundle?.user.role === "admin";
const useIsMac = () => typeof navigator !== "undefined" && /Mac|iP/.test(navigator.platform);

/** "Offline. Showing what was saved at 8:42 am." Null when all's well. */
export const useSyncStatus = (): string | null => {
  const { offline, waiting, syncedAt, bundle } = useAppState();
  const today = useToday();
  if (!offline || !bundle) return null;
  if (waiting) return `Offline. ${plural(waiting, "change")} will send when you’re back.`;
  if (!syncedAt) return "Offline.";
  const at = sydneyTime(new Date(syncedAt));
  return `Offline. Showing what was saved ${at.date === today ? `at ${sayTime(at.minutes, bundle.user.prefs.clock24)}` : "last time"}.`;
};

export const leave = async (waiting: number) => {
  if (waiting && !(await confirm({ title: "Sign out anyway?", body: `${plural(waiting, "change")} ${waiting === 1 ? "hasn’t" : "haven’t"} been sent yet, and signing out will lose ${waiting === 1 ? "it" : "them"}.`, action: "Sign out", danger: true }))) return;
  try {
    await signOut();
  } catch {
    toast("Couldn’t sign out. Check your connection and try again.", { tone: "danger" });
  }
};

/** The answer, on every page but the one that's all about it. */
const NowLine = () => {
  const live = useLiveDay();
  if (!live || live.now.until === null || live.now.phase === "none" || live.now.phase === "after") return null;
  const { now, minutes, known } = live;
  const block = now.block;
  const between = now.phase === "gap" || now.phase === "before";
  const about = between ? now.next : block;
  if (!about || (now.phase === "before" && now.until! - minutes > 90)) return null;
  const left = duration(now.until! - minutes);
  return (
    <Link href="/today" onClick={backToNow} className="press mx-3 mb-2 hidden rounded-control px-3 py-2 hover:bg-wash lg:block">
      <span className="flex items-center gap-2 font-medium">
        {about.subject && <SubjectDot colour={about.subject.colour} />}
        <span className="truncate">{now.phase === "free" ? "Free period" : nameOf(about, known)}</span>
      </span>
      <span className="block text-small text-fg-3 tabular-nums">{between ? `in ${left}${roomOf(about) ? `, ${sayRoom(roomOf(about)!)}` : ""}` : `${left} left`}</span>
    </Link>
  );
};

const Account = () => {
  const router = useRouter();
  const { bundle, waiting } = useAppState();
  if (!bundle) return <div className="h-16" />;
  const { user } = bundle;
  const dark = resolveTheme(user.prefs.theme) === "dark";
  const initial = (user.name.trim()[0] ?? "?").toUpperCase();
  return (
    <Menu
      label="Your account"
      placement="top-start"
      className="w-60"
      header={<div className="px-2.5 pt-1.5 pb-2 text-small text-fg-3 [overflow-wrap:anywhere]">{user.email}</div>}
      items={[
        { label: dark ? "Light theme" : "Dark theme", icon: dark ? <Sun size={16} /> : <Moon size={16} />, onSelect: () => patchPrefs({ theme: dark ? "light" : "dark" }) },
        { label: "Settings", icon: <Settings2 size={16} />, onSelect: () => router.push("/settings") },
        { label: "Send feedback", icon: <MessageSquare size={16} />, onSelect: () => setUi({ feedback: true }) },
        { label: "Keyboard shortcuts", icon: <Keyboard size={16} />, keys: "?", onSelect: () => setUi({ shortcuts: true }) },
        { label: "Sign out", icon: <LogOut size={16} />, apart: true, onSelect: () => void leave(waiting) },
      ]}
      trigger={(props) => (
        <button {...props} type="button" className="press m-3 mt-0 flex h-13 items-center gap-3 rounded-control px-2 text-left hover:bg-wash max-lg:justify-center aria-expanded:bg-wash">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-wash-2 text-small font-semibold">{initial}</span>
          <span className="min-w-0 flex-1 max-lg:sr-only">
            <span className="sr-only">Your account: </span>
            <span className="block truncate font-medium">{user.name}</span>
            <span className="block text-small text-fg-3">{user.role === "admin" ? "Admin" : user.yearGroup ? `Year ${user.yearGroup}` : ""}</span>
          </span>
          <ChevronsUpDown size={15} aria-hidden className="shrink-0 text-fg-3 max-lg:hidden" />
        </button>
      )}
    />
  );
};

const Sidebar = () => {
  const path = usePathname();
  const lit = useDayArc();
  const wind = useWindUp();
  const status = useSyncStatus();
  const mac = useIsMac();
  const places = useIsAdmin() ? [...PLACES, ADMIN] : PLACES;
  const at = places.findIndex((p) => path === p.href || path.startsWith(`${p.href}/`));
  const { bundle } = useAppState();
  return (
    <aside className="side">
      <Link href="/today" onClick={backToNow} {...wind} aria-label="Synchron, today" className="wind-up mx-3 mt-5 mb-5 flex h-11 items-center gap-3 rounded-control px-3 max-lg:justify-center max-lg:px-0">
        <DayMark lit={lit} size={26} />
        <span className="flex flex-col leading-none max-lg:hidden">
          <span className="text-lead font-semibold tracking-[-0.03em]">Synchron</span>
          <span className="mt-1 text-micro text-fg-2">for SGHS</span>
        </span>
      </Link>
      <nav aria-label="Main" className="px-3 max-lg:px-2">
        <ul className="side__list">
          <li aria-hidden className="side__pill" style={{ "--at": Math.max(0, at), opacity: at < 0 ? 0 : 1 } as React.CSSProperties} />
          {places.map(({ href, label, icon: Icon }) => {
            const here = path === href || path.startsWith(`${href}/`);
            return (
              <li key={href}>
                <Link href={href} onClick={href === "/today" ? backToNow : undefined} aria-current={here ? "page" : undefined} className="side__item">
                  <Icon size={19} strokeWidth={here ? 2.1 : 1.8} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={() => openPalette()} className="side__item mt-3 [--row:3.75rem] lg:[--row:2.5rem]">
          <Search size={19} strokeWidth={1.8} aria-hidden />
          Search
          <Kbd className="ml-auto max-lg:hidden">{mac ? "⌘ K" : "Ctrl K"}</Kbd>
        </button>
      </nav>
      <div className="flex-1" />
      {status && (
        <p role="status" className="mx-6 mb-3 text-small text-pretty text-fg-2 max-lg:mx-2 max-lg:text-center max-lg:text-micro">
          <span className="max-lg:hidden">{status}</span>
          <span className="lg:hidden">Offline</span>
        </p>
      )}
      {bundle && path !== "/today" && <NowLine />}
      <Account />
    </aside>
  );
};

const Tabs = () => {
  const path = usePathname();
  const lit = useDayArc();
  const wind = useWindUp();
  const [today, week, tasks, settings] = PLACES;
  const { bundle } = useAppState();
  const date = useToday();
  useMinute();
  const due = bundle ? groupTasks(bundle.tasks, date).filter((g) => ["overdue", "today"].includes(g.id)).reduce((n, g) => n + g.tasks.length, 0) : 0;
  const tab = (place: Place, extra?: ReactNode) => {
    const here = path === place.href || path.startsWith(`${place.href}/`);
    return (
      <Link key={place.href} href={place.href} aria-current={here ? "page" : undefined} className="tabs__item">
        <span className="tabs__line relative"><place.icon size={22} strokeWidth={here ? 2.1 : 1.8} aria-hidden />{extra}</span>
        {place.label}
      </Link>
    );
  };
  return (
    <nav aria-label="Main" className="tabs">
      <Link href={today.href} onClick={backToNow} {...wind} aria-current={path === today.href ? "page" : undefined} className="tabs__item wind-up">
        <DayMark lit={lit} size={22} />
        Today
      </Link>
      {tab(week)}
      {tab(tasks, due > 0 && <><span aria-hidden className="absolute -top-0.5 -right-1 size-2 rounded-full bg-accent shadow-[0_0_0_2px_var(--ground)]" /><span className="sr-only">{due} due, </span></>)}
      <button type="button" onClick={() => openPalette()} className="tabs__item">
        <Search size={22} strokeWidth={1.8} aria-hidden />
        Search
      </button>
      {tab(settings)}
    </nav>
  );
};

const StatusLine = () => {
  const status = useSyncStatus();
  return status ? <p role="status" className="status px-5 py-1.5 text-center text-small text-fg-2">{status}</p> : null;
};

/** Sidebar, rail or tab bar, and the page. */
export const Shell = ({ children }: { children: ReactNode }) => {
  const router = useRouter();
  const admin = useIsAdmin();
  const go = (href: string) => () => { if (href === "/today") backToNow(); router.push(href); };
  useHotkeys({
    ...Object.fromEntries((admin ? [...PLACES, ADMIN] : PLACES).map((p) => [p.key, go(p.href)])),
    "/": () => openPalette(),
    "?": () => setUi({ shortcuts: true }),
    n: () => openQuickAdd(),
  });
  // A day someone's gone to is for now, not for the next time they come back to Today.
  const path = usePathname();
  useEffect(() => { if (path !== "/today") backToNow(); }, [path]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (document.querySelector(".modal--palette[open]")) setUi({ palette: false });
      else if (!document.querySelector("dialog[open]")) openPalette();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  return (
    <>
      <a href="#page" className={cx("fixed top-2 left-2 z-50 -translate-y-20 rounded-control bg-fg px-4 py-2 font-medium text-ground focus:translate-y-0")}>Skip to the page</a>
      <Sidebar />
      <main id="page" tabIndex={-1} className="main outline-none">{children}</main>
      <StatusLine />
      <Tabs />
    </>
  );
};
