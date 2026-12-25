import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DELETE as deleteAnnouncement, PATCH as patchAnnouncement } from "@/app/api/admin/announcements/[id]/route";
import { GET as listAnnouncements, POST as postAnnouncement } from "@/app/api/admin/announcements/route";
import { GET as audit } from "@/app/api/admin/audit/route";
import { PATCH as patchFeedback } from "@/app/api/admin/feedback/[id]/route";
import { GET as listFeedback } from "@/app/api/admin/feedback/route";
import { GET as listImports } from "@/app/api/admin/imports/route";
import { GET as overview } from "@/app/api/admin/overview/route";
import { GET as getSchool, PUT as putSchool } from "@/app/api/admin/school/route";
import { GET as getSettings, PUT as putSettings } from "@/app/api/admin/settings/route";
import { DELETE as deleteUser, PATCH as patchUser } from "@/app/api/admin/users/[id]/route";
import { GET as listUsers } from "@/app/api/admin/users/route";
import { GET as authOptions } from "@/app/api/auth-options/route";
import { GET as bundle } from "@/app/api/bundle/route";
import { adminFeedbackSchema, adminImportSchema, adminOverviewSchema, adminSchoolSchema, adminUsersSchema, announcementSchema, auditEntrySchema, type AdminUser, type AuditEntry } from "@/lib/api/contract";
import { sghs } from "@/lib/schools/sghs";
import { addDays, sydneyTime } from "@/lib/timetable/time";
import { getDb } from "@/server/db";
import { dailyActive, feedback, importLog, importMonth, session, timetable, user } from "@/server/db/schema";
import { DEFAULT_SETTINGS, rememberSettings } from "@/server/school";
import { monthOf } from "@/server/time";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { admin, call, person, withDatabase } from "@/test/server";

withDatabase();

let cookie: string;
let me: Awaited<ReturnType<typeof admin>>;
beforeEach(async () => {
  me = await admin({ email: "boss@example.com" });
  cookie = me.cookie;
  rememberSettings("sghs", DEFAULT_SETTINGS);
});
const entries = async (): Promise<AuditEntry[]> => (await call(audit, { cookie })).json.entries.map((entry: unknown) => auditEntrySchema.parse(entry));

describe("who gets in", () => {
  it("is admins only, for every route", async () => {
    const student = await person();
    const routes: [unknown, string, object?][] = [
      [overview, "GET"],
      [listUsers, "GET"],
      [patchUser, "PATCH", { role: "admin" }],
      [deleteUser, "DELETE"],
      [getSchool, "GET"],
      [putSchool, "PUT", { school: sghs.defaults }],
      [getSettings, "GET"],
      [putSettings, "PUT", { settings: DEFAULT_SETTINGS }],
      [listImports, "GET"],
      [listAnnouncements, "GET"],
      [postAnnouncement, "POST", {}],
      [patchAnnouncement, "PATCH", {}],
      [deleteAnnouncement, "DELETE"],
      [listFeedback, "GET"],
      [patchFeedback, "PATCH", { status: "done" }],
      [audit, "GET"],
    ];
    for (const [handler, method, body] of routes) {
      expect((await call(handler, { method, body, params: { id: student.id }, cookie: student.cookie })).status).toBe(403);
      expect((await call(handler, { method, body, params: { id: student.id } })).status).toBe(401);
    }
    expect((await (await getDb()).select().from(user).where(eq(user.id, student.id)))[0].role).toBe("student");
  });
});

describe("people", () => {
  const list = async (query = "") => adminUsersSchema.parse((await call(listUsers, { path: `/?${query}`, cookie })).json);
  const patch = (id: string, body: object, as = cookie) => call(patchUser, { method: "PATCH", params: { id }, body, cookie: as });

  it("come newest first, 30 at a time, each of them once", async () => {
    const db = await getDb();
    const at = new Date("2026-06-01T00:00:00Z");
    await db.insert(user).values(Array.from({ length: 70 }, (_, i) => ({ id: `u${String(i).padStart(2, "0")}`, name: `Student ${i}`, email: `s${i}@example.com`, emailVerified: true, schoolId: "sghs", createdAt: new Date(at.getTime() + Math.floor(i / 4) * 1000) })));
    const seen: AdminUser[] = [];
    let cursor: string | null = null;
    do {
      const page = await list(cursor ? `cursor=${cursor}` : "");
      expect(page.total).toBe(71);
      expect(page.users.length).toBeLessThanOrEqual(30);
      seen.push(...page.users);
      cursor = page.nextCursor;
    } while (cursor);
    expect(new Set(seen.map(({ id }) => id)).size).toBe(71);
    expect(seen.map(({ createdAt }) => createdAt)).toEqual([...seen.map(({ createdAt }) => createdAt)].sort().reverse());
    expect((await call(listUsers, { path: "/?cursor=bm9wZQ", cookie })).status).toBe(400);
  });

  it("can be found by name or address, taking what's typed literally", async () => {
    await person({ name: "Alex 100%", email: "alex@example.com" });
    await person({ name: "Sam_Lee", email: "sam@school.example" });
    const found = async (q: string) => (await list(`q=${encodeURIComponent(q)}`)).users.map(({ name }) => name);
    expect(await found("ALEX")).toEqual(["Alex 100%"]);
    expect(await found("school.ex")).toEqual(["Sam_Lee"]);
    expect(await found("%")).toEqual(["Alex 100%"]);
    expect(await found("m_L")).toEqual(["Sam_Lee"]);
    expect(await found("' or 1=1 --")).toEqual([]);
  });

  it("show what an admin needs, and nobody from another school", async () => {
    const student = await person();
    await person({ schoolId: "elsewhere" });
    const db = await getDb();
    await db.insert(timetable).values({ userId: student.id, data: sampleTimetable() });
    await db.insert(importLog).values({ id: "a", schoolId: "sghs", userId: student.id, status: "ok", counted: true, model: "m", costMicros: 1 });
    const { users, total } = await list();
    expect(total).toBe(2);
    expect(users.find(({ id }) => id === student.id)).toMatchObject({ hasTimetable: true, importsThisMonth: 1, disabled: false, role: "student" });
  });

  it("can be narrowed down to admins, accounts that are off, and ones never confirmed", async () => {
    process.env.ADMIN_EMAILS = "Owner@example.com, unproved@example.com";
    try {
      await person({ email: "owner@example.com" });
      await person({ email: "unproved@example.com", emailVerified: false });
      await person({ email: "off@example.com", disabled: true });
      await person({ email: "plain@example.com" });
      const shown = async (query: string) => (await list(query)).users.map(({ email }) => email).sort();
      expect(await shown("show=admins")).toEqual(["boss@example.com", "owner@example.com"]);
      expect(await shown("show=off")).toEqual(["off@example.com"]);
      expect(await shown("show=unconfirmed")).toEqual(["unproved@example.com"]);
      expect(await shown("show=admins&q=owner")).toEqual(["owner@example.com"]);
      expect(await shown("show=nonsense")).toHaveLength(5);
      expect((await list("show=admins")).total).toBe(2);
    } finally {
      delete process.env.ADMIN_EMAILS;
    }
  });

  it("can be switched off, which signs them out", async () => {
    const student = await person();
    expect((await patch(student.id, { disabled: true })).json.user).toMatchObject({ disabled: true });
    expect((await call(bundle, { cookie: student.cookie })).status).toBe(401);
    expect(await (await getDb()).select().from(session).where(eq(session.userId, student.id))).toHaveLength(0);
    expect((await patch(student.id, { disabled: false })).json.user).toMatchObject({ disabled: false });
    expect(await entries()).toMatchObject([
      { action: "user.enable", target: student.email, actorEmail: "boss@example.com" },
      { action: "user.disable", target: student.email },
    ]);
  });

  it("can be made admins and back, but not before confirming their address", async () => {
    const student = await person();
    await patch(student.id, { role: "admin" });
    expect((await call(overview, { cookie: student.cookie })).status).toBe(200);
    await patch(student.id, { role: "student" });
    expect((await call(overview, { cookie: student.cookie })).status).toBe(403);
    const unconfirmed = await person({ emailVerified: false });
    expect((await patch(unconfirmed.id, { role: "admin" })).json.error.code).toBe("conflict");
  });

  it("can't include yourself, an owner, or someone at another school", async () => {
    process.env.ADMIN_EMAILS = "owner@example.com";
    try {
      const owner = await person({ email: "owner@example.com" });
      const stranger = await person({ schoolId: "elsewhere" });
      for (const [id, status] of [[me.id, 403], [owner.id, 403], [stranger.id, 404], ["nobody", 404]] as const) {
        expect((await patch(id, { disabled: true })).status).toBe(status);
        expect((await patch(id, { role: "student" })).status).toBe(status);
        expect((await call(deleteUser, { method: "DELETE", params: { id }, cookie })).status).toBe(status);
      }
      expect(await entries()).toEqual([]);
      expect((await list("q=owner")).users[0]).toMatchObject({ role: "admin", owner: true });
      expect((await list("q=boss")).users[0]).toMatchObject({ role: "admin", owner: false });
    } finally {
      delete process.env.ADMIN_EMAILS;
    }
  });

  it("can be deleted, leaving no name behind in the log", async () => {
    const student = await person();
    await patch(student.id, { disabled: true });
    expect((await call(deleteUser, { method: "DELETE", params: { id: student.id }, cookie })).status).toBe(204);
    expect((await call(deleteUser, { method: "DELETE", params: { id: student.id }, cookie })).status).toBe(404);
    const log = await entries();
    expect(log.map(({ action, target }) => [action, target])).toEqual([
      ["user.delete", "Deleted account"],
      ["user.disable", "Deleted account"],
    ]);
  });
});

describe("the school", () => {
  const put = (school: unknown, version?: string) => call(putSchool, { method: "PUT", body: { school, version }, cookie });
  const get = async () => adminSchoolSchema.parse((await call(getSchool, { cookie })).json);

  it("starts from the defaults, and what's saved reaches students", async () => {
    expect((await call(getSchool, { cookie })).json.school).toEqual(sghs.defaults);
    const school = structuredClone(sghs.defaults);
    school.days.push({ date: "2027-05-05", type: "note", label: "Photo day" });
    expect((await put(school)).json.school).toEqual(school);
    const student = await person();
    expect((await call(bundle, { cookie: student.cookie })).json.school.days.at(-1).label).toBe("Photo day");
    expect(await entries()).toMatchObject([{ action: "school.update", detail: "Wednesday 5 May: Note: Photo day" }]);
  });

  it("doesn't let one admin undo another's change without knowing", async () => {
    const opened = await get();
    const withDay = (label: string) => ({ ...opened.school, days: [...opened.school.days, { date: "2027-05-05", type: "note", label }] });
    const first = await put(withDay("Photo day"), opened.version);
    expect(first.status).toBe(200);
    const second = await put(withDay("Sports day"), opened.version);
    expect(second.status).toBe(409);
    expect(second.json.error.code).toBe("conflict");
    const now = await get();
    expect(now.school.days.at(-1)?.label).toBe("Photo day");
    // The version a save gives back is the one the next save needs, and saving settings doesn't get in the way.
    expect(now.version).toBe(first.json.version);
    await call(putSettings, { method: "PUT", body: { settings: DEFAULT_SETTINGS }, cookie });
    expect((await put(withDay("Sports day"), now.version)).status).toBe(200);
    expect((await entries()).filter(({ action }) => action === "school.update")).toHaveLength(2);
  });

  it("lets only one of two saves at the same moment through", async () => {
    const { school, version } = await get();
    const saves = await Promise.all(["One", "Two", "Three"].map((label) => put({ ...school, days: [{ date: "2027-05-05", type: "note", label }] }, version)));
    expect(saves.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
  });

  it("says who a change would affect", async () => {
    expect((await get()).usage).toEqual({ years: [{ yearGroup: 9, students: 1, timetables: 0, swapped: 0 }], slots: [] });
    const year = Number(sydneyTime().date.slice(0, 4));
    const add = async (data: unknown, values: Partial<typeof user.$inferInsert> = {}) => {
      const { id } = await person(values);
      await (await getDb()).insert(timetable).values({ userId: id, data });
    };
    const sample = sampleTimetable(year);
    await add(sample, { prefs: { flipWeeks: true } });
    await add({ ...sample, lessons: sample.lessons.filter(({ slotId }) => slotId !== "5") });
    await add(sampleTimetable(year - 1)); // last year's, which nobody sees
    await add({ yearGroup: 9, schoolYear: year, lessons: "broken" });
    await add(sample, { schoolId: "elsewhere" });
    await add({ ...sample, yearGroup: 10 }, { yearGroup: 10 });
    const { usage } = await get();
    expect(usage.years).toEqual([{ yearGroup: 9, students: 5, timetables: 4, swapped: 1 }, { yearGroup: 10, students: 1, timetables: 1, swapped: 0 }]);
    expect(usage.slots.find(({ yearGroup, slotId }) => yearGroup === 9 && slotId === "5")?.students).toBe(1);
    expect(usage.slots.find(({ yearGroup, slotId }) => yearGroup === 9 && slotId === "1")?.students).toBe(2);
    expect(usage.slots.find(({ yearGroup, slotId }) => yearGroup === 10 && slotId === "1")?.students).toBe(1);
  });

  it("has to add up", async () => {
    const { schedules, terms, days } = sghs.defaults;
    const [term] = terms;
    const cases: [object, RegExp][] = [
      [{ schedules: [...schedules, { ...schedules[0], id: "again" }], terms, days }, /Year 9 is in two/],
      [{ schedules: [...schedules, { ...schedules[0], yearGroups: [] }], terms, days }, /share an id/],
      [{ schedules, terms: [term, { ...term, id: "x" }], days }, /overlap/],
      [{ schedules, terms: [{ ...term, weekOne: "2026-01-27" }], days }, /start on a Monday/],
      [{ schedules, terms: [{ ...term, end: "2026-04-31" }], days }, /isn't a real date/],
      [{ schedules, terms, days: [{ date: "2027-01-01", type: "bells", label: "Exams", scheduleId: "ghost" }] }, /Choose which bells/],
      [{ schedules: [{ ...schedules[0], slots: [...schedules[0].slots].reverse() }], terms, days }, /in order/],
      [{ terms, days }, /schedules/],
    ];
    for (const [school, message] of cases) {
      const reply = await put(school);
      expect(reply.status).toBe(400);
      expect(reply.json.error.message).toMatch(message);
    }
    expect(await entries()).toEqual([]);
  });
});

it("changes the switches, and says what changed", async () => {
  expect((await call(getSettings, { cookie })).json.settings).toEqual(DEFAULT_SETTINGS);
  const settings = { ...DEFAULT_SETTINGS, signupsEnabled: false, monthlyCapCents: 250 };
  expect((await call(putSettings, { method: "PUT", body: { settings }, cookie })).json.settings).toEqual(settings);
  expect((await call(authOptions)).json.signups).toBe(false);
  expect(await entries()).toMatchObject([{ action: "settings.update", detail: "sign-ups: on to off, monthly cap: US$5.00 to US$2.50" }]);
  for (const bad of [{ monthlyCapCents: -1 }, { importsPerDay: 1.5 }, { signupsEnabled: "yes" }]) {
    expect((await call(putSettings, { method: "PUT", body: { settings: { ...settings, ...bad } }, cookie })).status).toBe(400);
  }
});

it("adds, edits and removes announcements", async () => {
  const input = { title: "Hall closed", body: "Use the gym.", tone: "warning", startsAt: "2026-05-01T00:00:00Z", endsAt: null };
  const post = (body: object) => call(postAnnouncement, { method: "POST", body, cookie });
  const { announcement: made } = (await post(input)).json;
  expect(announcementSchema.parse(made)).toMatchObject({ title: "Hall closed", startsAt: "2026-05-01T00:00:00.000Z" });
  expect((await post({ ...input, endsAt: "2026-04-01T00:00:00Z" })).json.error.message).toBe("It has to end after it starts.");
  expect((await post({ ...input, startsAt: "soon" })).status).toBe(400);

  const patch = (id: string, body: object) => call(patchAnnouncement, { method: "PATCH", params: { id }, body, cookie });
  expect((await patch(made.id, { title: "Hall open" })).json.announcement).toMatchObject({ title: "Hall open", body: "Use the gym.", tone: "warning" });
  expect((await patch(made.id, { endsAt: "2026-04-01T00:00:00Z" })).status).toBe(400);
  expect((await patch("nothing-here", { title: "x" })).status).toBe(404);
  expect((await call(listAnnouncements, { cookie })).json.announcements).toHaveLength(1);
  expect((await call(deleteAnnouncement, { method: "DELETE", params: { id: made.id }, cookie })).status).toBe(204);
  expect((await call(listAnnouncements, { cookie })).json.announcements).toHaveLength(0);
  expect((await entries()).map(({ action, target }) => `${action} ${target}`)).toEqual(["announcement.delete Hall open", "announcement.update Hall open", "announcement.create Hall closed"]);
});

it("goes through feedback", async () => {
  const student = await person();
  await (await getDb()).insert(feedback).values([
    { id: "f1", schoolId: "sghs", userId: student.id, kind: "idea", message: "More dots" },
    { id: "f2", schoolId: "elsewhere", kind: "idea", message: "Not ours" },
  ]);
  const { feedback: list } = (await call(listFeedback, { cookie })).json;
  expect(list.map((item: unknown) => adminFeedbackSchema.parse(item))).toMatchObject([{ id: "f1", userEmail: student.email, status: "open" }]);
  const patch = (id: string) => call(patchFeedback, { method: "PATCH", params: { id }, body: { status: "done" }, cookie });
  expect((await patch("f1")).json.feedback).toMatchObject({ status: "done", userEmail: student.email });
  expect((await patch("f2")).status).toBe(404);
});

it("adds up the numbers", async () => {
  const today = sydneyTime().date;
  const db = await getDb();
  const student = await person({ lastActiveAt: new Date(), createdAt: new Date(Date.now() - 40 * 86_400_000) });
  await db.insert(timetable).values({ userId: student.id, data: sampleTimetable() });
  await db.insert(dailyActive).values([{ schoolId: "sghs", date: addDays(today, -13), count: 4 }, { schoolId: "sghs", date: addDays(today, -20), count: 9 }]);
  await db.insert(importLog).values([
    { id: "1", schoolId: "sghs", userId: student.id, status: "ok", counted: true, model: "m", costMicros: 3_600 },
    { id: "2", schoolId: "sghs", status: "failed", errorCode: "timeout", counted: false, model: "m", costMicros: 100 },
    { id: "3", schoolId: "sghs", userId: student.id, status: "running", counted: true, model: "m", costMicros: 9_000 },
    { id: "4", schoolId: "elsewhere", status: "ok", counted: true, model: "m", costMicros: 1 },
  ]);
  await db.insert(importMonth).values({ schoolId: "sghs", month: monthOf(), spentMicros: 3_700 });
  const numbers = adminOverviewSchema.parse((await call(overview, { cookie })).json);
  expect(numbers.users).toMatchObject({ total: 2, newThisWeek: 1, withTimetable: 1, unconfirmedThisWeek: 0 });
  expect(numbers.working).toEqual({ email: true, importing: true });
  await person({ emailVerified: false });
  expect((await call(overview, { cookie })).json.users).toMatchObject({ total: 3, newThisWeek: 2, unconfirmedThisWeek: 1 });
  expect(numbers.users.activeToday).toBeGreaterThanOrEqual(1);
  expect(numbers.imports).toEqual({ today: 3, thisMonth: 3, failedThisMonth: 1, spendCents: 0.37, capCents: DEFAULT_SETTINGS.monthlyCapCents, enabled: true });
  expect(numbers.daily).toHaveLength(14);
  expect(numbers.daily[0]).toEqual({ date: addDays(today, -13), signups: 0, active: 4, imports: 0 });
  expect(numbers.daily[13]).toMatchObject({ date: today, signups: 1, imports: 3 });

  const { imports } = (await call(listImports, { cookie })).json;
  expect(imports.map((row: unknown) => adminImportSchema.parse(row))).toHaveLength(2);
  expect(imports.find((row: { id: string }) => row.id === "1")).toMatchObject({ userEmail: student.email, costCents: 0.36 });
});
