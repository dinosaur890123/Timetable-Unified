import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bundle, ProfilePatch, Task } from "@/lib/api/contract";
import { sghs } from "@/lib/schools/sghs";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { ApiError } from "./api";
import { applyOps, createStore, queueOp, STORE_KEY, type Op } from "./store";

const task = (id: string, title = id): Task => ({ id, title, notes: "", subjectId: null, due: null, dueSlotId: null, doneAt: null, createdAt: "2026-05-01", updatedAt: "2026-05-01" });
const bundle = (id = "imogen", tasks: Task[] = []): Bundle => ({
  user: { id, name: "Imogen", email: "i@example.com", emailVerified: true, role: "student", yearGroup: 9, createdAt: "2026-01-01", prefs: { theme: "system", accent: "blue", ambient: true, clock24: false, flipWeeks: false, yearCheckedFor: null } },
  timetable: sampleTimetable(), school: sghs.defaults, tasks,
  announcements: [{ id: "a1", title: "Sport", body: "", tone: "info", startsAt: "", endsAt: null, createdAt: "" }],
  imports: { enabled: true, remainingToday: 5 }, serverTime: "2026-05-11T00:00:00Z",
});

/** A server that can be switched off, and a device that remembers. */
const world = () => {
  let server = bundle();
  let up: true | ApiError = true;
  const disk = new Map<string, string>();
  const calls: string[] = [];
  const reach = (what: string) => {
    calls.push(what);
    if (up !== true) throw up;
  };
  const api = {
    bundle: vi.fn(async () => { reach("bundle"); return structuredClone(server); }),
    putTask: vi.fn(async (t: Task) => { reach(`task ${t.title}`); server = applyOps(server, [{ id: "", kind: "task", task: t }]); return { task: t }; }),
    deleteTask: vi.fn(async (id: string) => { reach(`delete ${id}`); server = { ...server, tasks: server.tasks.filter((t) => t.id !== id) }; }),
    patchProfile: vi.fn(async (patch: ProfilePatch) => { reach(`profile ${JSON.stringify(patch)}`); server = applyOps(server, [{ id: "", kind: "profile", patch }]); return { user: server.user }; }),
    dismissAnnouncement: vi.fn(async (id: string) => { reach(`dismiss ${id}`); server = { ...server, announcements: [] }; }),
    putTimetable: vi.fn(async (timetable: Bundle["timetable"]) => { reach("timetable"); server = { ...server, timetable }; return { timetable: timetable! }; }),
    deleteTimetable: vi.fn(async () => { reach("no timetable"); server = { ...server, timetable: null }; }),
  };
  const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) };
  const refused: string[] = [];
  const open = (extra = {}) => createStore({ api: api as never, storage, onRefused: (m) => refused.push(m), ...extra });
  return {
    api, disk, calls, refused, open,
    setServer: (next: Bundle) => { server = next; },
    server: () => server,
    goOffline: () => { up = new ApiError("offline", "Offline"); },
    fail: (error: ApiError) => { up = error; },
    comeBack: () => { up = true; },
  };
};
type Store = ReturnType<ReturnType<typeof world>["open"]>;
const started = async (store: Store) => { store.start(); await store.settled(); return store; };
const titles = (store: Store) => store.get().bundle?.tasks.map((t) => t.title);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("opening", () => {
  it("shows what's on the device before the network answers", async () => {
    const w = world();
    await started(w.open());
    w.setServer(bundle("imogen", [task("1", "New")]));
    const store = w.open();
    store.start();
    expect(store.get()).toMatchObject({ status: "ready", offline: false });
    expect(titles(store)).toEqual([]);
    await store.settled();
    expect(titles(store)).toEqual(["New"]);
  });
  it("works offline from the copy, and says so", async () => {
    const w = world();
    await started(w.open());
    w.goOffline();
    const store = await started(w.open());
    expect(store.get()).toMatchObject({ status: "ready", offline: true });
  });
  it("says when there's nothing to show, and recovers by itself", async () => {
    const w = world();
    w.goOffline();
    const store = await started(w.open());
    expect(store.get()).toMatchObject({ status: "failed", offline: true, bundle: null });
    w.comeBack();
    await vi.advanceTimersByTimeAsync(4100);
    expect(store.get()).toMatchObject({ status: "ready", offline: false });
  });
  it("ignores a copy it doesn't recognise", async () => {
    const w = world();
    for (const bad of ["{", "null", '{"v":0}', '{"v":1,"base":{}}']) {
      w.disk.set(STORE_KEY, bad);
      const store = w.open();
      store.start();
      expect(store.get().status).toBe("loading");
      store.stop();
    }
  });
});

describe("the outbox", () => {
  it("keeps changes made offline, across a restart, and sends them in order when it's back", async () => {
    const w = world();
    const first = await started(w.open());
    w.goOffline();
    first.saveTask(task("1", "Worksheet"));
    first.patchProfile({ prefs: { theme: "dark" } });
    first.patchProfile({ prefs: { accent: "moss" }, name: "Immy" });
    first.dismiss("a1");
    await first.settled();
    expect(first.get()).toMatchObject({ waiting: 3, offline: true, bundle: { user: { name: "Immy", prefs: { theme: "dark", accent: "moss", clock24: false } }, announcements: [] } });
    first.stop();

    const second = w.open();
    second.start();
    expect(titles(second)).toEqual(["Worksheet"]);
    await second.settled();
    expect(second.get().waiting).toBe(3);

    w.comeBack();
    w.calls.length = 0;
    await second.refresh();
    await second.settled();
    expect(w.calls).toEqual(["bundle", "task Worksheet", 'profile {"prefs":{"theme":"dark","accent":"moss"},"name":"Immy"}', "dismiss a1"]);
    expect(second.get()).toMatchObject({ waiting: 0, offline: false });
    expect(w.server()).toMatchObject({ user: { name: "Immy" }, announcements: [], tasks: [{ title: "Worksheet" }] });
  });
  it("sends only the last of several changes to one task", () => {
    const op = (id: string, extra: object) => ({ id, ...extra }) as Op;
    let ops = queueOp([], op("a", { kind: "task", task: task("1", "One") }));
    ops = queueOp(ops, op("b", { kind: "task", task: task("2") }));
    ops = queueOp(ops, op("c", { kind: "task", task: task("1", "Won") }));
    expect(ops.map((o) => o.id)).toEqual(["b", "c"]);
    ops = queueOp(ops, op("d", { kind: "task-delete", taskId: "1" }));
    expect(ops.map((o) => o.id)).toEqual(["b", "d"]);
    expect(applyOps(bundle("x", [task("1")]), ops).tasks.map((t) => t.id)).toEqual(["2"]);
  });
  it("doesn't lose a change made while the one before it was being sent", async () => {
    const w = world();
    const store = await started(w.open());
    let letGo = () => {};
    w.api.putTask.mockImplementationOnce(async (t: Task) => { await new Promise<void>((r) => { letGo = r; }); return { task: t }; });
    store.saveTask(task("1", "First"));
    store.saveTask(task("1", "Second"));
    expect(titles(store)).toEqual(["Second"]);
    letGo();
    await store.settled();
    expect(titles(store)).toEqual(["Second"]);
    expect(w.server().tasks[0].title).toBe("Second");
    expect(store.get().waiting).toBe(0);
  });
  it("doesn't let an older bundle undo a change that went through while it was on its way", async () => {
    const w = world();
    const store = await started(w.open());
    let letGo = () => {};
    const old = structuredClone(w.server());
    w.api.bundle.mockImplementationOnce(async () => { await new Promise<void>((r) => { letGo = r; }); return old; });
    const refreshing = store.refresh();
    store.saveTask(task("1", "Kept"));
    await vi.waitFor(() => expect(w.server().tasks).toHaveLength(1));
    letGo();
    await refreshing;
    await store.settled();
    expect(titles(store)).toEqual(["Kept"]);
  });
  it("drops what the server won't take and says why, then carries on", async () => {
    const w = world();
    const store = await started(w.open());
    w.api.putTask.mockRejectedValueOnce(new ApiError("bad_request", "That title’s too long.", 400));
    store.saveTask(task("1", "Bad"));
    store.saveTask(task("2", "Good"));
    await store.settled();
    expect(w.refused).toEqual(["That title’s too long."]);
    expect(titles(store)).toEqual(["Good"]);
  });
  it("waits out a busy server", async () => {
    const w = world();
    const store = await started(w.open());
    w.fail(new ApiError("rate_limited", "Slow down", 429, 9));
    store.saveTask(task("1"));
    await store.settled();
    expect(store.get()).toMatchObject({ waiting: 1, offline: false });
    w.comeBack();
    await vi.advanceTimersByTimeAsync(8000);
    expect(store.get().waiting).toBe(1);
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.get().waiting).toBe(0);
  });
});

describe("whose it is", () => {
  it("never sends one student's changes as another", async () => {
    const w = world();
    const first = await started(w.open());
    w.goOffline();
    first.saveTask(task("1", "Imogen’s"));
    await first.settled();
    first.stop();
    w.comeBack();
    w.setServer(bundle("tess"));
    const second = await started(w.open());
    expect(second.get()).toMatchObject({ waiting: 0, bundle: { user: { id: "tess" }, tasks: [] } });
    expect(w.api.putTask).toHaveBeenCalledTimes(1); // only the try that failed
  });
  it("forgets everything on sign-out, in every tab", async () => {
    const w = world();
    const cleared = vi.fn();
    const store = await started(w.open());
    const other = await started(w.open({ onCleared: cleared }));
    store.clear();
    expect(w.disk.size).toBe(0);
    other.reread();
    expect(cleared).toHaveBeenCalled();
    expect(other.get().bundle).toBeNull();
  });
  it("picks up what another tab did", async () => {
    const w = world();
    const [one, two] = [await started(w.open()), await started(w.open())];
    one.saveTask(task("1", "From the other tab"));
    two.reread();
    expect(titles(two)).toEqual(["From the other tab"]);
    two.saveTask(task("2", "And back"));
    one.reread();
    expect(titles(one)).toEqual(["From the other tab", "And back"]);
  });
});

describe("the timetable", () => {
  it("shows a change at once and puts it back if it doesn't save", async () => {
    const w = world();
    const store = await started(w.open());
    const mine = store.get().bundle!.timetable!;
    const renamed = { ...mine, subjects: mine.subjects.map((s) => ({ ...s, name: "Renamed" })) };
    w.goOffline();
    const saving = store.saveTimetable(renamed);
    expect(store.get().bundle?.timetable?.subjects[0].name).toBe("Renamed");
    await expect(saving).rejects.toThrow();
    expect(store.get().bundle?.timetable?.subjects[0].name).toBe("English");
    w.comeBack();
    await store.saveTimetable(null);
    expect(store.get().bundle?.timetable).toBeNull();
  });
});
