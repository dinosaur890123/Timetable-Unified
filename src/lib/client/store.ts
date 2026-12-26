import type { Bundle, ProfilePatch, Task } from "@/lib/api/contract";
import { moveToYear, schoolYearFor } from "@/lib/timetable/engine";
import { sydneyTime } from "@/lib/timetable/time";
import type { Timetable } from "@/lib/timetable/types";
import { ApiError, type Api } from "./api";

/**
 * Everything the app shows comes from one bundle. The last one is kept on the device, so the app opens from that and
 * catches up in the background. A change is shown at once and waits in the outbox until the server has it: what's on
 * screen is always the server's copy with the waiting changes laid over it, so nothing has to be undone by hand.
 *
 * localStorage, not IndexedDB, because it can be read before the first paint and a write is finished when it returns,
 * even if the tab is closed straight after ticking something off.
 */

export type Op = { id: string } & (
  | { kind: "task"; task: Task }
  | { kind: "task-delete"; taskId: string }
  | { kind: "profile"; patch: ProfilePatch }
  | { kind: "dismiss"; announcementId: string }
);
type NewOp = Op extends infer O ? (O extends Op ? Omit<O, "id"> : never) : never;

type Saved = { v: 1; base: Bundle; outbox: Op[]; syncedAt: number };

export type AppState = {
  /** `failed` means there's nothing saved here and it couldn't be fetched. */
  status: "loading" | "ready" | "failed";
  bundle: Bundle | null;
  offline: boolean;
  /** Changes the server hasn't got yet. */
  waiting: number;
  syncedAt: number | null;
  message: string | null;
};

export const STORE_KEY = "synchron:1";
export const LOADING: AppState = { status: "loading", bundle: null, offline: false, waiting: 0, syncedAt: null, message: null };

const RETRY = [4_000, 15_000, 45_000, 120_000, 600_000];

export const applyOps = (base: Bundle, ops: Op[]): Bundle =>
  ops.reduce<Bundle>((bundle, op) => {
    switch (op.kind) {
      case "task":
        return { ...bundle, tasks: bundle.tasks.some((t) => t.id === op.task.id) ? bundle.tasks.map((t) => (t.id === op.task.id ? op.task : t)) : [...bundle.tasks, op.task] };
      case "task-delete":
        return { ...bundle, tasks: bundle.tasks.filter((t) => t.id !== op.taskId) };
      case "profile": {
        const { prefs, ...rest } = op.patch;
        // The server moves the timetable to the new year as well (src/server/profile.ts).
        const timetable = rest.yearGroup === undefined ? bundle.timetable : moveToYear(bundle.timetable, rest.yearGroup, schoolYearFor(bundle.school, sydneyTime(new Date(bundle.serverTime)).date));
        return { ...bundle, timetable, user: { ...bundle.user, ...rest, prefs: { ...bundle.user.prefs, ...prefs } } };
      }
      case "dismiss":
        return { ...bundle, announcements: bundle.announcements.filter((a) => a.id !== op.announcementId) };
    }
  }, base);

/** Adds a change, folding it into one that's already waiting for the same thing. */
export const queueOp = (ops: Op[], op: Op): Op[] => {
  if (op.kind === "task" || op.kind === "task-delete") {
    const id = op.kind === "task" ? op.task.id : op.taskId;
    return [...ops.filter((o) => !((o.kind === "task" && o.task.id === id) || (o.kind === "task-delete" && o.taskId === id))), op];
  }
  if (op.kind === "profile") {
    const before = ops.find((o) => o.kind === "profile");
    const patch = before ? { ...before.patch, ...op.patch, ...(before.patch.prefs || op.patch.prefs ? { prefs: { ...before.patch.prefs, ...op.patch.prefs } } : {}) } : op.patch;
    return [...ops.filter((o) => o.kind !== "profile"), { ...op, patch }];
  }
  return [...ops.filter((o) => !(o.kind === "dismiss" && o.announcementId === op.announcementId)), op];
};

type Deps = {
  api: Pick<Api, "bundle" | "patchProfile" | "putTimetable" | "deleteTimetable" | "putTask" | "deleteTask" | "dismissAnnouncement">;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  onServerTime?: (serverTime: string, sentAt: number, receivedAt: number) => void;
  /** Something the student did was turned down, and why. */
  onRefused?: (message: string) => void;
  /** Signed out in another tab. */
  onCleared?: () => void;
  now?: () => number;
};

const looksRight = (saved: Saved | null): saved is Saved =>
  saved?.v === 1 && Boolean(saved.base?.user?.id && saved.base.user.prefs && saved.base.school?.schedules) && Array.isArray(saved.base.tasks) && Array.isArray(saved.outbox);

export const createStore = ({ api, storage, onServerTime, onRefused, onCleared, now = Date.now }: Deps) => {
  let state = LOADING;
  let saved: Saved | null = null;
  /** The server has said who's signed in since this page opened, so what's in the outbox is theirs to send. */
  let known = false;
  let writes = 0;
  let flushing: Promise<void> | null = null;
  let refreshing: Promise<void> | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let stopped = true;
  const listeners = new Set<() => void>();

  const set = (patch: Partial<AppState>) => {
    state = { ...state, ...patch };
    listeners.forEach((tell) => tell());
  };
  const show = (patch: Partial<AppState> = {}) => {
    if (saved) set({ status: "ready", bundle: applyOps(saved.base, saved.outbox), waiting: saved.outbox.length, syncedAt: saved.syncedAt, message: null, ...patch });
    else set(patch);
  };
  const keep = (next: Saved) => {
    saved = next;
    try {
      storage.setItem(STORE_KEY, JSON.stringify(next));
    } catch {
      // Private browsing or a full disk. It still works, it just won't open offline.
    }
  };
  const read = (): Saved | null => {
    try {
      const found = JSON.parse(storage.getItem(STORE_KEY) ?? "null") as Saved | null;
      return looksRight(found) ? found : null;
    } catch {
      return null;
    }
  };
  /** Another tab may have written since, so every change starts from what's stored. */
  const latest = () => read() ?? saved;

  const later = (error?: unknown) => {
    clearTimeout(retry);
    if (stopped) return;
    const wait = error instanceof ApiError && error.retryAfter ? error.retryAfter * 1000 : RETRY[Math.min(attempt, RETRY.length - 1)];
    attempt += 1;
    retry = setTimeout(() => void refresh(), wait);
  };

  const sendOne = async (op: Op): Promise<((bundle: Bundle) => Bundle) | null> => {
    if (op.kind === "task") {
      const { task } = await api.putTask(op.task);
      return (b) => applyOps(b, [{ id: "", kind: "task", task }]);
    }
    if (op.kind === "task-delete") await api.deleteTask(op.taskId);
    if (op.kind === "dismiss") await api.dismissAnnouncement(op.announcementId);
    if (op.kind === "profile") {
      const { user } = await api.patchProfile(op.patch);
      return (b) => ({ ...applyOps(b, [op]), user });
    }
    return (b) => applyOps(b, [op]);
  };

  const runOutbox = async () => {
    for (;;) {
      const held = latest();
      const op = held?.outbox[0];
      if (!held || !op) return;
      let apply: ((bundle: Bundle) => Bundle) | null = null;
      try {
        apply = await sendOne(op);
      } catch (error) {
        const failure = error instanceof ApiError ? error : new ApiError("internal", "Something went wrong. Try again in a moment.");
        if (failure.temporary || failure.status === 401 || failure.status === 408) {
          show({ offline: failure.code === "offline" });
          if (failure.status !== 401) later(failure);
          return;
        }
        onRefused?.(failure.message);
      }
      writes += 1;
      const after = latest();
      if (!after || after.base.user.id !== held.base.user.id) return;
      // Only this exact change is finished with. If it was changed again while it was being sent, that one still has to go.
      keep({ ...after, base: apply ? apply(after.base) : after.base, outbox: after.outbox.filter((o) => o.id !== op.id) });
      attempt = 0;
      show({ offline: false });
    }
  };

  const flush = (): Promise<void> => {
    if (!known || !latest()?.outbox.length) return Promise.resolve();
    const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
    flushing ??= (async () => {
      try {
        await (locks ? locks.request("synchron-outbox", runOutbox) : runOutbox());
      } finally {
        flushing = null;
      }
    })();
    return flushing;
  };

  const load = async () => {
    for (let tries = 0; tries < 4; tries++) {
      const before = writes;
      const sentAt = now();
      const base = await api.bundle();
      onServerTime?.(base.serverTime, sentAt, now());
      if (stopped) return;
      // A change went through while this was on its way, so it might be older than what we have.
      if (before !== writes) continue;
      const held = latest();
      const same = held?.base.user.id === base.user.id;
      keep({ v: 1, base, outbox: same ? held.outbox : [], syncedAt: now() });
      known = true;
      attempt = 0;
      clearTimeout(retry);
      show({ offline: false });
      break;
    }
  };

  const refresh = (): Promise<void> => {
    refreshing ??= (async () => {
      try {
        await load();
        await flush();
      } catch (error) {
        const failure = error instanceof ApiError ? error : null;
        if (failure?.status === 401) return;
        if (saved) show({ offline: failure?.code === "offline" });
        else set({ status: "failed", offline: failure?.code === "offline", message: failure?.message ?? "Something went wrong. Try again in a moment." });
        later(error);
      }
    })().finally(() => { refreshing = null; });
    return refreshing;
  };

  const push = (op: NewOp) => {
    const held = latest();
    if (!held) return;
    keep({ ...held, outbox: queueOp(held.outbox, { ...op, id: crypto.randomUUID() } as Op) });
    show();
    void flush();
  };

  const wipe = () => {
    saved = null;
    known = false;
    clearTimeout(retry);
    try {
      storage.removeItem(STORE_KEY);
    } catch {
      // Nothing was kept, then.
    }
  };

  return {
    get: () => state,
    subscribe: (tell: () => void) => {
      listeners.add(tell);
      return () => void listeners.delete(tell);
    },
    /** Shows what's saved straight away, then catches up. */
    start: () => {
      stopped = false;
      saved = read();
      show();
      void refresh();
    },
    stop: () => {
      stopped = true;
      clearTimeout(retry);
    },
    refresh,
    /** Resolves when nothing's being sent. */
    settled: async () => {
      await refreshing;
      await flushing;
    },
    /** Another tab changed something, or signed out. */
    reread: () => {
      const found = read();
      if (!found) {
        if (!saved) return;
        saved = null;
        set(LOADING);
        onCleared?.();
        return;
      }
      if (saved && found.base.user.id !== saved.base.user.id) known = false;
      saved = found;
      show();
    },
    saveTask: (task: Task) => push({ kind: "task", task }),
    deleteTask: (taskId: string) => push({ kind: "task-delete", taskId }),
    patchProfile: (patch: ProfilePatch) => push({ kind: "profile", patch }),
    dismiss: (announcementId: string) => push({ kind: "dismiss", announcementId }),
    /**
     * Saves the whole timetable. It isn't queued for later, because replaying an old copy could undo a change made on
     * another device. Shown at once, and put back if it doesn't save.
     */
    saveTimetable: async (timetable: Timetable | null) => {
      const held = latest();
      if (!held) return;
      const before = held.base.timetable;
      keep({ ...held, base: { ...held.base, timetable } });
      show();
      try {
        writes += 1;
        const result = timetable ? (await api.putTimetable(timetable)).timetable : (await api.deleteTimetable(), null);
        const after = latest();
        if (after) keep({ ...after, base: { ...after.base, timetable: result } });
      } catch (error) {
        const after = latest();
        if (after) keep({ ...after, base: { ...after.base, timetable: before } });
        throw error;
      } finally {
        writes += 1;
        show();
      }
    },
    /** Forgets this student on this device. */
    clear: () => {
      wipe();
      set(LOADING);
    },
  };
};

export type Store = ReturnType<typeof createStore>;
