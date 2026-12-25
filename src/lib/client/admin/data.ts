"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { AdminFeedback, AdminImport, AdminOverview, AdminSettings, Announcement, AuditEntry } from "@/lib/api/contract";
import { api, ApiError } from "../api";
import { store } from "../app";

/**
 * What the admin pages have fetched, in memory only: never written to the device, and gone when the tab closes. A page shows what it
 * had last time straight away and catches up behind it.
 */

export type Fetched<T> = { data: T | null; error: ApiError | null; loading: boolean; /** When this copy arrived. */ at: number | null };
const NOTHING: Fetched<never> = { data: null, error: null, loading: true, at: null };

export type Resource<T> = {
  get: () => Fetched<T>;
  subscribe: (tell: () => void) => () => void;
  /** Fetches it again. What's there stays on screen meanwhile. */
  refresh: () => Promise<void>;
  /** Puts in something the server has just told us. */
  put: (change: (data: T) => T) => void;
};

/** Set once the server says this person isn't an admin, whatever the copy on the device says. */
let refused = false;
const watchers = new Set<() => void>();
export const noteRefusal = (error: unknown) => {
  if (!(error instanceof ApiError) || error.status !== 403 || refused) return;
  // Some refusals are about one thing, like changing yourself. This is about being here at all.
  void api.admin.settings().catch((again) => {
    if (!(again instanceof ApiError) || again.status !== 403) return;
    refused = true;
    watchers.forEach((tell) => tell());
    void store.refresh();
  });
};
export const useRefused = () => useSyncExternalStore((tell) => { watchers.add(tell); return () => watchers.delete(tell); }, () => refused, () => false);

export const asApiError = (error: unknown) => (error instanceof ApiError ? error : new ApiError("internal", "Something went wrong. Try again in a moment."));

export const makeResource = <T,>(fetcher: () => Promise<T>): Resource<T> => {
  let state: Fetched<T> = NOTHING;
  let running: Promise<void> | null = null;
  /** Counts what's been put in by hand, so a slower answer from before it doesn't undo it. */
  let puts = 0;
  const listeners = new Set<() => void>();
  const set = (next: Partial<Fetched<T>>) => {
    state = { ...state, ...next };
    listeners.forEach((tell) => tell());
  };
  const refresh = (): Promise<void> => {
    running ??= (async () => {
      set({ loading: true });
      const before = puts;
      try {
        const data = await fetcher();
        set(before === puts ? { data, error: null, loading: false, at: Date.now() } : { error: null, loading: false });
      } catch (error) {
        noteRefusal(error);
        set({ error: asApiError(error), loading: false });
      } finally {
        running = null;
      }
    })();
    return running;
  };
  return {
    get: () => state,
    subscribe: (tell) => { listeners.add(tell); return () => void listeners.delete(tell); },
    refresh,
    put: (change) => {
      if (state.data === null) return;
      puts += 1;
      set({ data: change(state.data) });
    },
  };
};

export const overview = makeResource<AdminOverview>(() => api.admin.overview());
export const settings = makeResource<AdminSettings>(async () => (await api.admin.settings()).settings);
export const imports = makeResource<AdminImport[]>(async () => (await api.admin.imports()).imports);
export const announcements = makeResource<Announcement[]>(async () => (await api.admin.announcements()).announcements);
export const feedback = makeResource<AdminFeedback[]>(async () => (await api.admin.feedback()).feedback);
export const audit = makeResource<AuditEntry[]>(async () => (await api.admin.audit()).entries);

const FRESH = 3_000;

/** Reads one, fetching it when the page opens, when the connection comes back, and when someone returns to the tab. */
export const useResource = <T,>(resource: Resource<T>): Fetched<T> => {
  useEffect(() => {
    const freshen = () => {
      const { at, error } = resource.get();
      if (!document.hidden && (error || at === null || Date.now() - at > FRESH)) void resource.refresh();
    };
    freshen();
    window.addEventListener("online", freshen);
    document.addEventListener("visibilitychange", freshen);
    return () => {
      window.removeEventListener("online", freshen);
      document.removeEventListener("visibilitychange", freshen);
    };
  }, [resource]);
  return useSyncExternalStore(resource.subscribe, resource.get, () => NOTHING as Fetched<T>);
};
