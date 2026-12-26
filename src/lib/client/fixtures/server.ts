import type { Bundle, Task } from "@/lib/api/contract";
import { sghs } from "@/lib/schools/sghs";
import { moveToYear, nextSchoolDay, schoolYearFor } from "@/lib/timetable/engine";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { addDays, sydneyTime } from "@/lib/timetable/time";
import type { SchoolData, Timetable } from "@/lib/timetable/types";
import { nowMs, schoolNow } from "../clock";
import { adminReply, buildAdmin, showing, type AdminData } from "./admin";

/**
 * A made-up server that lives in the browser, for working on the app without a backend. Development only:
 * NEXT_PUBLIC_FIXTURES=1 npm run dev, then `?fixture=` one of the names below to start again as someone else. What you
 * change is kept for the tab's life, reloads included. `?at=2026-05-11T09:20` moves the clock (see clock.ts).
 *
 *   default      a full two-week timetable for whatever year the clock is in
 *   new          just signed up: no year group, no timetable
 *   empty        no timetable
 *   only-a, only-b   one week added
 *   last-year    a timetable from the year before
 *   free         some free periods, and one short day
 *   early        a period 0 and a period 6
 *   long         long names, to see what breaks
 *   year-10      year 10 is open too, without a period 5
 *   altered      today runs to different bells
 *   admin        an admin, with announcements waiting (and admin-new, admin-trouble: see admin.ts)
 *   offline, broken, slow   how it behaves when the network doesn't
 */

type Database = {
  scenario: string;
  bundle: Bundle;
  admin: AdminData;
  dismissed: string[];
};

const KEY = "synchron:fixture";
const iso = (ago = 0) => new Date(nowMs() - ago).toISOString();
const HOUR = 3_600_000;
const uuid = () => crypto.randomUUID();

const withLessons = (timetable: Timetable, keep: (l: Timetable["lessons"][number]) => boolean): Timetable => {
  const lessons = timetable.lessons.filter(keep);
  return { ...timetable, lessons, subjects: timetable.subjects.filter((s) => lessons.some((l) => l.subjectId === s.id)) };
};

const timetableFor = (scenario: string, schoolYear: number): Timetable | null => {
  const full = sampleTimetable(schoolYear);
  switch (scenario) {
    case "new":
    case "empty":
      return null;
    case "only-a":
      return withLessons(full, (l) => l.week === "A");
    case "only-b":
      return withLessons(full, (l) => l.week === "B");
    case "last-year":
      return { ...full, schoolYear: schoolYear - 1 };
    case "free":
      return withLessons(full, (l) => !(l.weekday === 1 && l.slotId === "3") && !(l.weekday === 3 && ["4", "5"].includes(l.slotId)));
    case "early":
      return {
        ...full,
        lessons: [
          ...full.lessons,
          ...(["A", "B"] as const).flatMap((week) => [
            { week, weekday: 1, slotId: "0", subjectId: "visual-arts", teacher: "S Larkin", room: "101" },
            { week, weekday: 1, slotId: "6", subjectId: "sport", teacher: "K Rowe", room: "Gym" },
          ]),
        ],
      };
    case "long":
      return {
        ...full,
        subjects: full.subjects.map((s) => (s.id === "english" ? { ...s, name: "English Extension and Creative Writing Workshop" } : s.id === "mathematics" ? { ...s, name: "Mathematics Pathway 5.3 Advanced" } : s)),
        lessons: full.lessons.map((l) => (l.subjectId === "english" ? { ...l, teacher: "Ms Alexandrina Featherstonehaugh", room: "Library Seminar 2" } : l)),
      };
    default:
      return full;
  }
};

const schoolFor = (scenario: string, date: string): SchoolData => {
  const school = structuredClone(sghs.defaults);
  if (scenario === "year-10") {
    const [nine] = school.schedules;
    school.schedules.push({ ...nine, id: "year-10", name: "Year 10", yearGroups: [10], slots: nine.slots.filter((slot) => slot.id !== "5") });
  }
  if (scenario !== "altered") return school;
  school.schedules.push({
    id: "early-finish",
    name: "Early finish",
    yearGroups: [],
    slots: [
      { id: "1", label: "Period 1", kind: "class", start: "08:55", end: "09:40" },
      { id: "2", label: "Period 2", kind: "class", start: "09:45", end: "10:30" },
      { id: "R1", label: "Recess", kind: "break", start: "10:30", end: "10:50" },
      { id: "3", label: "Period 3", kind: "class", start: "10:50", end: "11:35" },
      { id: "4", label: "Period 4", kind: "class", start: "11:40", end: "12:25" },
      { id: "L1", label: "Lunch", kind: "break", start: "12:25", end: "13:05" },
      { id: "5", label: "Period 5", kind: "class", start: "13:05", end: "13:50" },
    ],
  });
  school.days.push({ date, type: "bells", label: "Early finish for parent-teacher night", scheduleId: "early-finish" });
  return school;
};

const tasksFor = (timetable: Timetable | null, school: SchoolData, date: string): Task[] => {
  if (!timetable) return [];
  const day = nextSchoolDay({ school, timetable, yearGroup: 9 }, date);
  const due = day?.date ?? date;
  const slot = (subject: string) => day?.slots.find((s) => s.lesson?.subjectId === subject)?.id ?? null;
  const make = (title: string, subjectId: string | null, when: string | null, extra: Partial<Task> = {}): Task => ({
    id: uuid(), title, notes: "", subjectId, due: when, dueSlotId: null, doneAt: null, createdAt: iso(30 * HOUR), updatedAt: iso(30 * HOUR), ...extra,
  });
  // Something that makes sense for whichever subject is second that day.
  const second = day?.slots.filter((s) => s.kind === "class" && s.lesson)[1]?.lesson?.subjectId ?? "mathematics";
  const homework: Record<string, string> = {
    mathematics: "Exercise 7C, odd numbers", english: "Annotate the poem", science: "Prac write-up", pdhpe: "Bring a hat and water bottle", "visual-arts": "Two pages in the art diary",
    geography: "Finish the climate graph", "design-technology": "Sketch three ideas for the lamp", "textiles-technology": "Bring thread and bobbins",
  };
  return [
    make(homework[second] ?? "Bring permission note", second, due, { dueSlotId: slot(second) }),
    make("Bring art diary", null, due),
    make("Finish lab report on reaction rates", "science", addDays(due, 2), { notes: "Graph on page 2 still needs units." }),
    make("Read to chapter 9", "english", addDays(due, 3)),
    make("Return camp form", null, addDays(due, 8)),
    make("Find a topic for the geography project", "geography", null),
    make("Label diagram of the heart", "pdhpe", addDays(due, -1), { doneAt: iso(20 * HOUR) }),
  ];
};

const build = (scenario: string): Database => {
  const { date } = schoolNow();
  const school = schoolFor(scenario, date);
  const timetable = timetableFor(scenario, schoolYearFor(school, date));
  const admin = scenario.startsWith("admin");
  const bundle: Bundle = {
    user: {
      id: `student-${scenario}`, name: scenario === "new" ? "" : "Imogen Vale", email: "imogen.vale@example.com", emailVerified: true,
      role: admin ? "admin" : "student", yearGroup: scenario === "new" ? null : 9,
      prefs: { theme: "system", accent: "blue", ambient: true, clock24: false, flipWeeks: false, yearCheckedFor: null }, createdAt: iso(400 * HOUR),
    },
    timetable, school, tasks: tasksFor(timetable, school, date), announcements: [],
    imports: { enabled: true, remainingToday: 5 }, serverTime: iso(),
  };
  const data = buildAdmin(scenario, bundle);
  return { scenario, bundle, admin: admin ? data : { ...data, announcements: [] }, dismissed: [] };
};

const save = (db: Database) => sessionStorage.setItem(KEY, JSON.stringify(db));
let opened = false;
const open = (): Database => {
  const asked = opened ? null : new URLSearchParams(window.location.search).get("fixture");
  opened = true;
  const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Database | null;
  if (kept && (!asked || asked === kept.scenario)) return kept;
  const db = build(asked ?? "default");
  save(db);
  return db;
};

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const gone = () => new Response(null, { status: 204 });
const fail = (status: number, code: string, message: string) => json({ error: { code, message } }, status);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const fakeFetch = async (path: string, init: RequestInit): Promise<Response> => {
  const db = open();
  const method = init.method ?? "GET";
  const url = new URL(path, window.location.origin);
  const route = `${method} ${url.pathname}`;
  const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
  const id = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
  const { bundle } = db;

  // `admin-offline` and the rest only trouble the admin pages, for someone whose timetable is already on the device.
  const network = url.pathname.startsWith("/api/admin/") ? db.scenario.replace("admin-", "") : db.scenario;
  if (network === "offline" || !navigator.onLine) throw new TypeError("Failed to fetch");
  await wait(network === "slow" ? 2500 : 60);
  if (network === "broken") return fail(503, "unavailable", "Synchron is having trouble. Try again in a few minutes.");
  const done = <T>(result: T) => {
    save(db);
    return result;
  };

  if (route === "GET /api/bundle") return json({ ...bundle, announcements: showing(db.admin.announcements).filter((a) => !db.dismissed.includes(a.id)), serverTime: iso() } satisfies Bundle);
  if (route === "PATCH /api/profile") {
    if (body.yearGroup !== undefined) bundle.timetable = moveToYear(bundle.timetable, body.yearGroup, schoolYearFor(bundle.school, sydneyTime(new Date(iso())).date));
    bundle.user = { ...bundle.user, ...body, prefs: { ...bundle.user.prefs, ...body.prefs } };
    return done(json({ user: bundle.user }));
  }
  if (route === "PUT /api/timetable") {
    bundle.timetable = body.timetable;
    return done(json(body));
  }
  if (route === "DELETE /api/timetable") {
    bundle.timetable = null;
    return done(gone());
  }
  if (route === "POST /api/import") {
    // Tests say what the reader finds, how long it takes and what goes wrong: see e2e/import.spec.ts.
    const staged = (window as { stagedImport?: { wait?: number; fail?: [number, string, string]; draft?: unknown } }).stagedImport;
    await wait(staged?.wait ?? 2600);
    if (init.signal?.aborted) throw new DOMException("Stopped", "AbortError");
    if (staged?.fail) return fail(...staged.fail);
    const week = (init.body as FormData).get("week") === "A" ? "A" : "B";
    const full = sampleTimetable(schoolYearFor(bundle.school, schoolNow().date));
    bundle.imports.remainingToday = Math.max(0, bundle.imports.remainingToday - 1);
    if (staged?.draft) return done(json({ draft: staged.draft, remainingToday: bundle.imports.remainingToday }));
    return done(json({
      draft: {
        week, subjects: full.subjects,
        lessons: full.lessons.filter((l) => l.week === week).map(({ weekday, slotId, subjectId, teacher, room }) => ({ weekday, slotId, subjectId, room, teacher: weekday === 3 && slotId === "3" ? null : teacher })),
        issues: [
          { weekday: 3, slotId: "3", field: "teacher", message: "The teacher’s name was cut off." },
          { weekday: 5, slotId: "2", field: "room", message: "There’s no room for this one." },
        ],
      },
      remainingToday: bundle.imports.remainingToday,
    }));
  }
  if (url.pathname.startsWith("/api/tasks/")) {
    const at = bundle.tasks.findIndex((t) => t.id === id);
    if (method === "DELETE") {
      if (at >= 0) bundle.tasks.splice(at, 1);
      return done(gone());
    }
    const task = body as Task;
    if (at < 0) bundle.tasks.push(task);
    else if (bundle.tasks[at].updatedAt <= task.updatedAt) bundle.tasks[at] = task;
    return done(json({ task: at < 0 ? task : bundle.tasks[at] }));
  }
  if (url.pathname.startsWith("/api/announcements/")) {
    db.dismissed.push(url.pathname.split("/")[3]);
    return done(gone());
  }
  if (route === "POST /api/feedback") {
    db.admin.feedback.unshift({ id: uuid(), userName: bundle.user.name, userEmail: bundle.user.email, page: null, ...body, status: "open", createdAt: iso() });
    return done(gone());
  }
  if (route === "GET /api/account/export") return json({ user: bundle.user, timetable: bundle.timetable, tasks: bundle.tasks });
  if (route === "DELETE /api/account") {
    sessionStorage.removeItem(KEY);
    return gone();
  }

  if (url.pathname.startsWith("/api/admin/")) {
    if (bundle.user.role !== "admin") return fail(403, "forbidden", "Only admins can do that.");
    const reply = adminReply(db.admin, db.scenario, bundle, method, url, body);
    if (reply) return done(reply.status === 204 ? gone() : json(reply.data, reply.status));
  }
  return fail(404, "not_found", "That isn’t there.");
};
