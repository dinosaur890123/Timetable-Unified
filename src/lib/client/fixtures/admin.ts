import type {
  AdminFeedback, AdminImport, AdminOverview, AdminSchool, AdminSettings, AdminUser, Announcement, AuditEntry, Bundle, SchoolUsage,
} from "@/lib/api/contract";
import { changesAsText, describeChanges } from "@/lib/timetable/changes";
import { addDays, sydneyTime } from "@/lib/timetable/time";
import { nowMs, schoolNow } from "../clock";
import { makeFeedback, makeImports, makePeople } from "./people";

/**
 * The admin half of the made-up server. `?fixture=admin` is an ordinary week, `admin-new` a site nobody has joined, `admin-trouble` a bad day.
 * `admin-offline`, `admin-broken` and `admin-slow` are what the pages do when only they can't be reached.
 */

export type AdminData = {
  settings: AdminSettings;
  users: AdminUser[];
  announcements: Announcement[];
  imports: AdminImport[];
  feedback: AdminFeedback[];
  audit: AuditEntry[];
};

const HOUR = 3_600_000;
const iso = (ago = 0) => new Date(nowMs() - ago).toISOString();
const uuid = () => crypto.randomUUID();
const ME = "imogen.vale@example.com";

const announcement = (title: string, body: string, tone: Announcement["tone"], from: number, to: number | null): Announcement =>
  ({ id: uuid(), title, body, tone, startsAt: iso(from * HOUR), endsAt: to === null ? null : iso(to * HOUR), createdAt: iso(Math.max(from, 1) * HOUR) });

export const buildAdmin = (scenario: string, bundle: Bundle): AdminData => {
  const { user } = bundle;
  const me: AdminUser = {
    id: user.id, name: user.name, email: user.email, emailVerified: true, role: user.role, owner: false, yearGroup: user.yearGroup, disabled: false,
    hasTimetable: bundle.timetable !== null, importsThisMonth: 0, lastActiveAt: iso(), createdAt: user.createdAt,
  };
  const settings: AdminSettings = { signupsEnabled: true, importsEnabled: true, monthlyCapCents: 500, importsPerDay: 6 };
  if (scenario === "admin-new") return { settings, users: [me], announcements: [], imports: [], feedback: [], audit: [] };
  const trouble = scenario === "admin-trouble";
  const boss = { id: "user-owner", name: "Odette Fairweather", email: "odette.fairweather@example.com", role: "admin", owner: true } as const;
  const people = makePeople(240, nowMs()).filter((p) => p.email !== ME);
  return {
    settings,
    users: [me, { ...people[60], emailVerified: true, disabled: false, ...boss }, ...people].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    announcements: [
      announcement("Sport is on the lower oval today", "Meet at the gate straight after Lunch 2. Bring a hat.", "info", 4, -7),
      announcement("Synchron will be down tonight", "From 10 to 10:15 pm.", "warning", 2, null),
      announcement("Photo day is Thursday", "Wear your blazer. Orders are due at the front office before recess.", "info", -40, -72),
      announcement("Welcome back", "", "info", 400, 260),
    ],
    imports: makeImports(people, nowMs(), { trouble }),
    feedback: makeFeedback(nowMs()),
    audit: [
      { id: "a1", actorEmail: ME, action: "settings.update", target: null, detail: "imports a day: 3 to 6", createdAt: iso(3 * HOUR) },
      { id: "a2", actorEmail: ME, action: "user.disable", target: people[17].email, detail: null, createdAt: iso(26 * HOUR) },
      { id: "a3", actorEmail: "odette.fairweather@example.com", action: "school.update", target: null, detail: "Year 9’s bells: Period 1 is 8:55 to 9:55 am, instead of 8:50 to 9:50 am\nFriday 22 May: Athletics carnival: No school", createdAt: iso(50 * HOUR) },
      { id: "a4", actorEmail: null, action: "announcement.create", target: "Welcome back", detail: null, createdAt: iso(400 * HOUR) },
    ],
  };
};

const daily = (db: AdminData, quiet: boolean): AdminOverview["daily"] => {
  const { date: today } = schoolNow();
  const on = (time: string) => sydneyTime(new Date(time)).date;
  return Array.from({ length: 14 }, (_, i) => {
    const date = addDays(today, i - 13);
    return {
      date,
      signups: db.users.filter((u) => on(u.createdAt) === date).length,
      active: quiet ? (i === 13 ? 1 : 0) : [92, 104, 121, 38, 31, 126, 133, 129, 118, 109, 41, 36, 138, 96][i],
      imports: db.imports.filter((x) => on(x.createdAt) === date).length,
    };
  });
};

const usageOf = (db: AdminData, bundle: Bundle): SchoolUsage => {
  const students = db.users.filter((u) => u.yearGroup === 9);
  const timetables = students.filter((u) => u.hasTimetable).length;
  const slots = new Set(bundle.timetable?.lessons.map((l) => l.slotId));
  return {
    years: students.length ? [{ yearGroup: 9, students: students.length, timetables, swapped: timetables > 20 ? 4 : 0 }] : [],
    slots: [...[...slots].map((slotId) => ({ yearGroup: 9, slotId, students: timetables })), ...(timetables > 20 ? [{ yearGroup: 9, slotId: "0", students: 11 }, { yearGroup: 9, slotId: "6", students: 34 }] : [])],
  };
};
const versionOf = (school: unknown) => {
  let hash = 0;
  for (const c of JSON.stringify(school)) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) | 0;
  return String(hash >>> 0);
};

/** What students can see right now, from everything that's been announced. */
export const showing = (list: Announcement[]) => {
  const now = iso();
  return list.filter((a) => a.startsAt <= now && (a.endsAt === null || a.endsAt > now));
};

type Reply = { status: number; data?: unknown };
const ok = (data: unknown): Reply => ({ status: 200, data });
const no = (status: number, code: string, message: string): Reply => ({ status, data: { error: { code, message } } });

export const adminReply = (db: AdminData, scenario: string, bundle: Bundle, method: string, url: URL, body: unknown): Reply | null => {
  const [, , , section, rawId] = url.pathname.split("/");
  const id = decodeURIComponent(rawId ?? "");
  const said = <T,>() => body as T;
  const note = (action: string, target: string | null = null, detail: string | null = null) => db.audit.unshift({ id: uuid(), actorEmail: bundle.user.email, action, target, detail, createdAt: iso() });
  const target = db.users.find((u) => u.id === id);
  const trouble = scenario === "admin-trouble";
  switch (`${method} ${section}`) {
    case "GET overview": {
      const { date } = schoolNow();
      const month = db.imports.filter((i) => sydneyTime(new Date(i.createdAt)).date.slice(0, 7) === date.slice(0, 7));
      const week = db.users.filter((u) => nowMs() - Date.parse(u.createdAt) < 7 * 24 * HOUR);
      const days = daily(db, scenario === "admin-new");
      return ok({
        users: { total: db.users.length, newThisWeek: week.length, activeToday: days[13].active, withTimetable: db.users.filter((u) => u.hasTimetable).length, unconfirmedThisWeek: trouble ? Math.ceil(week.length / 2) : 1 },
        imports: { today: days[13].imports, thisMonth: month.length, failedThisMonth: month.filter((i) => i.status === "failed").length, spendCents: trouble ? 431 : month.reduce((n, i) => n + i.costCents, 0), capCents: db.settings.monthlyCapCents, enabled: db.settings.importsEnabled },
        daily: days, openFeedback: db.feedback.filter((f) => f.status === "open").length, working: { email: !trouble, importing: true },
      } satisfies AdminOverview);
    }
    case "GET users": {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const show = url.searchParams.get("show");
      const all = db.users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q) && (show === "admins" ? u.role === "admin" : show === "off" ? u.disabled : show === "unconfirmed" ? !u.emailVerified : true));
      const from = Number(url.searchParams.get("cursor") ?? 0);
      return ok({ users: all.slice(from, from + 30), nextCursor: all.length > from + 30 ? String(from + 30) : null, total: all.length });
    }
    case "PATCH users": {
      if (!target) return no(404, "not_found", "That person isn't here any more.");
      if (id === bundle.user.id || target.owner) return no(403, "forbidden", "They can't be changed here.");
      const patch = said<{ role?: AdminUser["role"]; disabled?: boolean }>();
      if (patch.role === "admin" && !target.emailVerified) return no(409, "conflict", "They haven't confirmed their email address yet, so they can't be an admin.");
      if (patch.role) note("user.role", target.email, patch.role === "admin" ? "Made an admin" : "Made a student");
      if (patch.disabled !== undefined) note(patch.disabled ? "user.disable" : "user.enable", target.email);
      return ok({ user: Object.assign(target, patch) });
    }
    case "DELETE users":
      if (!target) return no(404, "not_found", "That person isn't here any more.");
      db.users = db.users.filter((u) => u.id !== id);
      note("user.delete", "Deleted account");
      return { status: 204 };
    case "GET school":
      return ok({ school: bundle.school, version: versionOf(bundle.school), usage: usageOf(db, bundle) } satisfies AdminSchool);
    case "PUT school": {
      const { school, version } = said<{ school: Bundle["school"]; version?: string }>();
      if (version !== undefined && version !== versionOf(bundle.school)) return no(409, "conflict", "Someone else has changed the bells and dates since you opened them.");
      note("school.update", null, changesAsText(describeChanges(bundle.school, school)) || "Saved with no changes");
      bundle.school = school;
      return ok({ school, version: versionOf(school) });
    }
    case "GET settings":
      return ok({ settings: db.settings });
    case "PUT settings":
      db.settings = said<{ settings: AdminSettings }>().settings;
      bundle.imports.enabled = db.settings.importsEnabled;
      note("settings.update", null, "Changed in the made-up server");
      return ok({ settings: db.settings });
    case "GET imports":
      return ok({ imports: db.imports.slice(0, 100) });
    case "GET announcements":
      return ok({ announcements: db.announcements });
    case "POST announcements": {
      const made = { ...said<Omit<Announcement, "id" | "createdAt">>(), id: uuid(), createdAt: iso() };
      db.announcements.unshift(made);
      note("announcement.create", made.title);
      return ok({ announcement: made });
    }
    case "PATCH announcements": {
      const found = db.announcements.find((a) => a.id === id);
      if (!found) return no(404, "not_found", "That announcement isn't there any more.");
      note("announcement.update", found.title);
      return ok({ announcement: Object.assign(found, body) });
    }
    case "DELETE announcements":
      note("announcement.delete", db.announcements.find((a) => a.id === id)?.title ?? null);
      db.announcements = db.announcements.filter((a) => a.id !== id);
      return { status: 204 };
    case "GET feedback":
      return ok({ feedback: db.feedback });
    case "PATCH feedback": {
      const found = db.feedback.find((f) => f.id === id);
      if (!found) return no(404, "not_found", "That feedback isn't there any more.");
      note(said<{ status: string }>().status === "done" ? "feedback.done" : "feedback.reopen", `Feedback (${found.kind})`);
      return ok({ feedback: Object.assign(found, body) });
    }
    case "GET audit":
      return ok({ entries: db.audit });
  }
  return null;
};
