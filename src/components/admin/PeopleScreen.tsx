"use client";

import { Search, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AdminUser, AdminUserFilter } from "@/lib/api/contract";
import { api, type ApiError } from "@/lib/client/api";
import { useClock24, useUser } from "@/lib/client/app";
import { asApiError, noteRefusal } from "@/lib/client/admin/data";
import { ago, people as sayPeople } from "@/lib/client/admin/words";
import { nowMs } from "@/lib/client/clock";
import { shortDate } from "@/lib/client/format";
import { sydneyTime } from "@/lib/timetable/time";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { Input, Select } from "../ui/Field";
import { IconButton } from "../ui/IconButton";
import { Tag } from "../ui/Kbd";
import { EmptyState, Notice, PageHeader, Skeleton } from "../ui/Page";
import { PersonSheet } from "./PersonSheet";

const FILTERS: { value: AdminUserFilter; label: string }[] = [
  { value: "everyone", label: "Everyone" }, { value: "admins", label: "Admins" }, { value: "off", label: "Turned off" }, { value: "unconfirmed", label: "Email not confirmed" },
];
const NOBODY: Record<AdminUserFilter, string> = {
  everyone: "Nobody has signed up yet.", admins: "Nobody else is an admin.", off: "No accounts are turned off.", unconfirmed: "Everyone has confirmed their email.",
};

type Found = { key: string; users: AdminUser[]; nextCursor: string | null; total: number };

/** The words that sum someone up, if anything about them is out of the ordinary. */
export const Standing = ({ user }: { user: AdminUser }) => (
  <>
    {user.owner ? <Tag>Owner</Tag> : user.role === "admin" && <Tag>Admin</Tag>}
    {user.disabled && <Tag tone="danger">Off</Tag>}
    {!user.emailVerified && <Tag tone="warn">Not confirmed</Tag>}
  </>
);

const COLUMNS = "md:grid-cols-[minmax(0,1fr)_6rem_10.5rem] lg:grid-cols-[minmax(0,1fr)_4.5rem_6rem_6rem_10.5rem]";

const Person = ({ user, me, clock24, onOpen }: { user: AdminUser; me: boolean; clock24: boolean; onOpen: () => void }) => (
  <li className="border-b border-line">
    <button
      type="button" onClick={onOpen}
      className={cx("-mx-3 grid w-[calc(100%+1.5rem)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-control px-3 py-2.5 text-left tabular-nums transition-colors duration-150 hover:bg-wash", COLUMNS)}
    >
      <span className="min-w-0">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2">
          <span className={cx("truncate font-medium", user.disabled && "text-fg-3")}>{user.name || "No name yet"}{me && <span className="font-normal text-fg-3"> (you)</span>}</span>
          <Standing user={user} />
        </span>
        <span className="block truncate text-small text-fg-3">{user.email}</span>
      </span>
      <span className="text-fg-2 max-lg:hidden">{user.yearGroup ? `Year ${user.yearGroup}` : <span className="text-fg-3">None</span>}</span>
      <span className="text-fg-2 max-md:hidden">{user.hasTimetable ? "Added" : <span className="text-fg-3">None</span>}</span>
      <span className="text-fg-2 max-lg:hidden">{shortDate(sydneyTime(new Date(user.createdAt)).date)}</span>
      <span className="text-fg-2 max-md:text-right max-md:text-small max-md:text-fg-3">
        <span className="sr-only">Last here: </span>{user.lastActiveAt ? <span className="max-sm:hidden">{ago(user.lastActiveAt, nowMs(), clock24)}</span> : <span className="text-fg-3 max-sm:hidden">Never</span>}
        <span className="sm:hidden">{user.lastActiveAt ? shortDate(sydneyTime(new Date(user.lastActiveAt)).date) : "Never"}</span>
      </span>
    </button>
  </li>
);

const PeopleSkeleton = () => (
  <div aria-hidden className="grid">
    {Array.from({ length: 9 }, (_, i) => <div key={i} className="grid gap-1.5 border-b border-line py-3"><Skeleton className="h-4.5 w-40" /><Skeleton className="h-3.5 w-56" /></div>)}
  </div>
);

export const PeopleScreen = () => {
  const params = useSearchParams();
  const me = useUser();
  const clock24 = useClock24();
  const asked = FILTERS.find((f) => f.value === params.get("show"))?.value ?? "everyone";
  const [typed, setTyped] = useState(params.get("q") ?? "");
  const [query, setQuery] = useState(typed.trim());
  const [show, setShow] = useState<AdminUserFilter>(asked);
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [more, setMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [chosen, setChosen] = useState<AdminUser | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const key = `${show} ${query}`;

  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), 220);
    return () => clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    let current = true;
    api.admin.users({ q: query, show }).then(
      (page) => { if (current) { setFound({ key, ...page }); setError(null); } },
      (failure) => { noteRefusal(failure); if (current) setError(asApiError(failure)); },
    );
    return () => { current = false; };
  }, [query, show, key, attempt]);
  useEffect(() => {
    if (!error) return;
    const again = () => setAttempt((n) => n + 1);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [error]);

  const loadMore = async () => {
    if (!found?.nextCursor) return;
    setMore(true);
    try {
      const page = await api.admin.users({ q: query, show, cursor: found.nextCursor });
      const seen = new Set(found.users.map((u) => u.id));
      setFound((now) => (now?.key === key ? { ...now, ...page, users: [...now.users, ...page.users.filter((u) => !seen.has(u.id))] } : now));
      setError(null);
    } catch (failure) {
      setError(asApiError(failure));
    }
    setMore(false);
  };

  const change = (user: AdminUser) => {
    setFound((now) => now && { ...now, users: now.users.map((u) => (u.id === user.id ? user : u)) });
    setChosen((now) => (now?.id === user.id ? user : now));
  };
  const remove = (id: string) => {
    setChosen(null);
    setFound((now) => now && { ...now, total: now.total - 1, users: now.users.filter((u) => u.id !== id) });
  };

  const waiting = found !== null && found.key !== key && !error;
  const offline = error?.code === "offline";
  const retry = <Button size={found ? "sm" : "md"} variant={found ? "secondary" : "primary"} onClick={() => setAttempt((n) => n + 1)}>Try again</Button>;
  const everyone = show === "everyone" && !query;

  return (
    <>
      <PageHeader className="mb-6 max-md:mb-4" title="People" subtitle={found ? (everyone ? `${sayPeople(found.total)} ${found.total === 1 ? "has" : "have"} signed up` : `${found.total === 0 ? "Nobody" : sayPeople(found.total)}${query ? ` matching “${query}”` : ""}`) : " "} />
      <div className="mb-4 flex flex-wrap gap-2.5">
        <div className="relative min-w-0 flex-[1_1_14rem] md:max-w-sm">
          <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-3" />
          <Input
            ref={box} type="search" aria-label="Search by name or email" placeholder="Name or email" value={typed} onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") setQuery(typed.trim()); }}
            autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={100} enterKeyHint="search" className="pr-10 pl-9 [&::-webkit-search-cancel-button]:hidden"
          />
          {typed && <IconButton size="sm" label="Clear" onClick={() => { setTyped(""); setQuery(""); box.current?.focus(); }} className="absolute top-1/2 right-1 -translate-y-1/2"><X size={15} /></IconButton>}
        </div>
        <Select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as AdminUserFilter)} className="w-52 max-sm:w-full">
          {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </Select>
      </div>

      {error && !found && (
        <EmptyState title={offline ? "You’re offline" : "That didn’t load"} action={retry}>
          {offline ? "The admin pages need a connection. Nothing about other people is kept on this device." : error.message}
        </EmptyState>
      )}
      {error && found && <Notice tone="warn" className="mb-4" action={retry}>{error.message}</Notice>}
      {!found && !error && <PeopleSkeleton />}
      {found && (
        <div className={waiting ? "stale" : undefined} aria-busy={waiting}>
          {found.users.length === 0 ? (
            <p className="py-8 text-fg-2">{query ? `Nobody has “${query}” in their name or email${show === "everyone" ? "" : ", in this list"}.` : NOBODY[show]}</p>
          ) : (
            <>
              <div aria-hidden className={cx("grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-line pb-2 text-small font-medium text-fg-3", COLUMNS)}>
                <span>Name</span><span className="max-lg:hidden">Year</span><span className="max-md:hidden">Timetable</span><span className="max-lg:hidden">Joined</span><span>Last here</span>
              </div>
              <ul aria-label="People">{found.users.map((user) => <Person key={user.id} user={user} me={user.id === me.id} clock24={clock24} onOpen={() => setChosen(user)} />)}</ul>
              {found.total > 30 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-5">
                  {found.nextCursor && <Button onClick={() => void loadMore()} busy={more}>Show more</Button>}
                  <span role="status" className="text-small text-fg-3 tabular-nums">{found.nextCursor ? `${found.users.length} of ${found.total}` : `That’s all ${found.total}`}</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
      <PersonSheet user={chosen} onClose={() => setChosen(null)} onChange={change} onRemove={remove} />
    </>
  );
};
