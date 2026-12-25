import type { AdminFeedback, AdminImport, AdminSettings, AdminUser, Announcement, AuditEntry, Bundle, Task } from "@/lib/api/contract";
import { sghs } from "@/lib/schools/sghs";
import { nextSchoolDay, schoolYearFor } from "@/lib/timetable/engine";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { addDays } from "@/lib/timetable/time";
import type { SchoolData, Timetable } from "@/lib/timetable/types";
import { nowMs, schoolNow } from "../clock";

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
 *   altered      today runs to different bells
 *   admin        an admin, with announcements waiting
 *   offline, broken, slow   how it behaves when the network doesn't
 */

type Database = {
  scenario: string;
  bundle: Bundle;
  settings: AdminSettings;
  users: AdminUser[];
  announcements: Announcement[];
  imports: AdminImport[];
  feedback: AdminFeedback[];
  audit: AuditEntry[];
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

const announcement = (title: string, body: string, tone: Announcement["tone"], id = uuid()): Announcement => ({ id, title, body, tone, startsAt: iso(4 * HOUR), endsAt: null, createdAt: iso(4 * HOUR) });

const PEOPLE = ["Imogen Vale", "Priya Raman", "Tess Holloway", "Mei Tanaka", "Zara Lindqvist", "Noor Aziz", "Clara Whitlock", "Anika Bose", "Freya Moss", "Juno Castellan", "Leila Haddad", "Ruby Okoye"];

const build = (scenario: string): Database => {
  const { date } = schoolNow();
  const school = schoolFor(scenario, date);
  const timetable = timetableFor(scenario, schoolYearFor(school, date));
  const admin = scenario === "admin";
  const announcements = admin ? [announcement("Sport is on the lower oval today", "Meet at the gate straight after Lunch 2. Bring a hat.", "info"), announcement("Synchron will be down tonight", "From 10 to 10:15 pm.", "warning")] : [];
  return {
    scenario,
    bundle: {
      user: {
        id: `student-${scenario}`, name: scenario === "new" ? "" : "Imogen Vale", email: "imogen.vale@example.com", emailVerified: true,
        role: admin ? "admin" : "student", yearGroup: scenario === "new" ? null : 9,
        prefs: { theme: "system", accent: "blue", ambient: true, clock24: false, flipWeeks: false }, createdAt: iso(400 * HOUR),
      },
      timetable, school, tasks: tasksFor(timetable, school, date), announcements,
      imports: { enabled: true, remainingToday: 5 }, serverTime: iso(),
    },
    settings: { signupsEnabled: true, importsEnabled: true, monthlyCapCents: 1000, importsPerDay: 5 },
    announcements,
    users: PEOPLE.map((name, i) => ({
      id: `user-${i}`, name, email: `${name.toLowerCase().replace(" ", ".")}@example.com`, emailVerified: i !== 4, role: i === 0 ? "admin" : "student",
      yearGroup: i === 4 ? null : 9, disabled: i === 7, hasTimetable: i % 4 !== 3, importsThisMonth: (i * 3) % 5, lastActiveAt: i === 4 ? null : iso(i * i * HOUR), createdAt: iso((i + 1) * 30 * HOUR),
    })),
    imports: PEOPLE.map((name, i) => ({
      id: `import-${i}`, userEmail: i === 9 ? null : `${name.toLowerCase().replace(" ", ".")}@example.com`, status: i % 5 === 4 ? "failed" : "ok", errorCode: i % 5 === 4 ? "not_a_timetable" : null,
      model: "gpt-5-mini", inputTokens: 1800 + i * 40, outputTokens: 1200 + i * 25, costCents: 0.3 + i / 50, durationMs: 6200 + i * 340, issues: i % 3, createdAt: iso(i * 7 * HOUR),
    })),
    feedback: [
      { id: "f1", userName: "Priya Raman", userEmail: "priya.raman@example.com", kind: "idea", message: "Could the week view show which room is closest to the canteen?", page: "/week", status: "open", createdAt: iso(5 * HOUR) },
      { id: "f2", userName: "Mei Tanaka", userEmail: "mei.tanaka@example.com", kind: "problem", message: "It read my Period 3 on Wednesday as History but it’s Geography. Easy to fix by hand, just letting you know.", page: "/import", status: "open", createdAt: iso(28 * HOUR) },
      { id: "f3", userName: null, userEmail: null, kind: "other", message: "Thank you, this is so much better than the portal.", page: null, status: "done", createdAt: iso(90 * HOUR) },
    ],
    audit: [
      { id: "a1", actorEmail: "imogen.vale@example.com", action: "settings.update", target: null, detail: "importsPerDay 3 to 5", createdAt: iso(3 * HOUR) },
      { id: "a2", actorEmail: "imogen.vale@example.com", action: "user.disable", target: "anika.bose@example.com", detail: null, createdAt: iso(50 * HOUR) },
    ],
  };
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

const daily = () => Array.from({ length: 14 }, (_, i) => ({ date: addDays(schoolNow().date, i - 13), signups: [2, 5, 3, 0, 1, 9, 14, 6, 4, 2, 0, 3, 7, 4][i], active: [18, 22, 25, 9, 7, 31, 44, 47, 45, 39, 14, 12, 52, 49][i], imports: [3, 6, 4, 0, 1, 12, 19, 8, 5, 3, 0, 2, 9, 5][i] }));

export const fakeFetch = async (path: string, init: RequestInit): Promise<Response> => {
  const db = open();
  const method = init.method ?? "GET";
  const url = new URL(path, window.location.origin);
  const route = `${method} ${url.pathname}`;
  const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
  const id = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
  const { bundle } = db;

  if (db.scenario === "offline" || !navigator.onLine) throw new TypeError("Failed to fetch");
  await wait(db.scenario === "slow" ? 2500 : 60);
  if (db.scenario === "broken") return fail(503, "unavailable", "Synchron is having trouble. Try again in a few minutes.");
  const done = <T>(result: T) => {
    save(db);
    return result;
  };

  if (route === "GET /api/bundle") return json({ ...bundle, serverTime: iso() } satisfies Bundle);
  if (route === "PATCH /api/profile") {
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
    bundle.announcements = bundle.announcements.filter((a) => a.id !== url.pathname.split("/")[3]);
    return done(gone());
  }
  if (route === "POST /api/feedback") {
    db.feedback.unshift({ id: uuid(), userName: bundle.user.name, userEmail: bundle.user.email, page: null, ...body, status: "open", createdAt: iso() });
    return done(gone());
  }
  if (route === "GET /api/account/export") return json({ user: bundle.user, timetable: bundle.timetable, tasks: bundle.tasks });
  if (route === "DELETE /api/account") {
    sessionStorage.removeItem(KEY);
    return gone();
  }

  if (url.pathname.startsWith("/api/admin/")) {
    if (bundle.user.role !== "admin") return fail(403, "forbidden", "Only admins can do that.");
    const [, , , section] = url.pathname.split("/");
    switch (`${method} ${section}`) {
      case "GET overview":
        return json({
          users: { total: 214, newThisWeek: 27, activeToday: 49, withTimetable: 188 },
          imports: { today: 5, thisMonth: 77, failedThisMonth: 6, spendCents: 31.4, capCents: db.settings.monthlyCapCents, enabled: db.settings.importsEnabled },
          daily: daily(), openFeedback: db.feedback.filter((f) => f.status === "open").length,
        });
      case "GET users": {
        const q = (url.searchParams.get("q") ?? "").toLowerCase();
        const users = db.users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q));
        return json({ users, nextCursor: null, total: users.length });
      }
      case "PATCH users":
        db.users = db.users.map((u) => (u.id === id ? { ...u, ...body } : u));
        return done(json({ user: db.users.find((u) => u.id === id) }));
      case "DELETE users":
        db.users = db.users.filter((u) => u.id !== id);
        return done(gone());
      case "GET school":
        return json({ school: bundle.school });
      case "PUT school":
        bundle.school = body.school;
        return done(json(body));
      case "GET settings":
        return json({ settings: db.settings });
      case "PUT settings":
        db.settings = body.settings;
        return done(json(body));
      case "GET imports":
        return json({ imports: db.imports });
      case "GET announcements":
        return json({ announcements: db.announcements });
      case "POST announcements": {
        const made = { ...body, id: uuid(), createdAt: iso() };
        db.announcements.unshift(made);
        bundle.announcements.unshift(made);
        return done(json({ announcement: made }));
      }
      case "PATCH announcements":
        db.announcements = db.announcements.map((a) => (a.id === id ? { ...a, ...body } : a));
        return done(json({ announcement: db.announcements.find((a) => a.id === id) }));
      case "DELETE announcements":
        db.announcements = db.announcements.filter((a) => a.id !== id);
        bundle.announcements = bundle.announcements.filter((a) => a.id !== id);
        return done(gone());
      case "GET feedback":
        return json({ feedback: db.feedback });
      case "PATCH feedback":
        db.feedback = db.feedback.map((f) => (f.id === id ? { ...f, ...body } : f));
        return done(json({ feedback: db.feedback.find((f) => f.id === id) }));
      case "GET audit":
        return json({ entries: db.audit });
    }
  }
  return fail(404, "not_found", "That isn’t there.");
};
