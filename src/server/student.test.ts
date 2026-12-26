import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DELETE as deleteAccount } from "@/app/api/account/route";
import { GET as exportAccount } from "@/app/api/account/export/route";
import { POST as dismiss } from "@/app/api/announcements/[id]/dismiss/route";
import { GET as bundle } from "@/app/api/bundle/route";
import { POST as sendFeedback } from "@/app/api/feedback/route";
import { PATCH as patchProfile } from "@/app/api/profile/route";
import { DELETE as deleteTask, PUT as putTask } from "@/app/api/tasks/[id]/route";
import { DELETE as deleteTimetable, PUT as putTimetable } from "@/app/api/timetable/route";
import { bundleSchema, type Task } from "@/lib/api/contract";
import { sghs } from "@/lib/schools/sghs";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { schoolYearFor } from "@/lib/timetable/engine";
import { sydneyTime } from "@/lib/timetable/time";
import { settled } from "@/server/background";
import { getDb } from "@/server/db";
import { announcement, announcementDismissal, dailyActive, feedback, importLog, job, schoolConfig, session, task, timetable, user, verification } from "@/server/db/schema";
import { startOfDay } from "@/server/time";
import { tidy } from "@/server/maintenance";
import { MAX_NOTES_BYTES, MAX_TASKS } from "@/server/tasks";
import { call, person, sessionFor, withDatabase } from "@/test/server";

withDatabase();

const ID = "0b8f9f8e-7c3f-4d57-9a53-3d2f4c1b6a01";
const newTask = (values: Partial<Task> = {}): Task => ({
  id: ID,
  title: "Read chapter 4",
  notes: "",
  subjectId: "english",
  due: "2026-05-12",
  dueSlotId: "1",
  doneAt: null,
  createdAt: "2026-05-10T01:00:00.000Z",
  updatedAt: "2026-05-10T01:00:00.000Z",
  ...values,
});
const put = (cookie: string, value: object, id = (value as Task).id) => call(putTask, { method: "PUT", params: { id }, body: value, cookie });
const announce = async (values: Partial<typeof announcement.$inferInsert> = {}) => {
  const db = await getDb();
  const id = crypto.randomUUID();
  await db.insert(announcement).values({ id, schoolId: "sghs", title: "Assembly moved", body: "It's in the hall.", tone: "info", startsAt: new Date(Date.now() - 1000), ...values });
  return id;
};

describe("the bundle", () => {
  it("has everything, in the shape the app expects", async () => {
    const { cookie, id } = await person();
    await call(putTimetable, { method: "PUT", body: { timetable: sampleTimetable() }, cookie });
    await put(cookie, newTask());
    await announce();
    const reply = await call(bundle, { cookie });
    expect(reply.status).toBe(200);
    expect(reply.headers.get("cache-control")).toBe("no-store");
    const parsed = bundleSchema.parse(reply.json);
    expect(reply.json).toEqual(parsed);
    expect(parsed.user.id).toBe(id);
    expect(parsed.timetable).toEqual(sampleTimetable());
    expect(parsed.tasks).toEqual([newTask()]);
    expect(parsed.announcements).toHaveLength(1);
    expect(parsed.announcements[0].startsAt).toMatch(/Z$/);
    expect(parsed.school).toEqual(sghs.defaults);
    expect(parsed.imports).toEqual({ enabled: true, remainingToday: 6 });
  });

  it("works for someone with nothing yet", async () => {
    const { cookie } = await person({ yearGroup: null });
    const parsed = bundleSchema.parse((await call(bundle, { cookie })).json);
    expect(parsed).toMatchObject({ timetable: null, tasks: [], announcements: [], user: { yearGroup: null, prefs: { theme: "system", accent: "blue" } } });
  });

  it("needs a session that's real, current and theirs", async () => {
    const { id, cookie } = await person();
    expect((await call(bundle)).json.error.code).toBe("unauthenticated");
    expect((await call(bundle, { cookie: cookie.slice(0, -6) })).status).toBe(401);
    const db = await getDb();
    await db.update(session).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(session.userId, id));
    expect((await call(bundle, { cookie })).status).toBe(401);
  });

  it("stops at once for an account that's switched off or not confirmed", async () => {
    for (const values of [{ disabled: true }, { emailVerified: false }]) {
      const { cookie } = await person(values);
      expect((await call(bundle, { cookie })).status).toBe(401);
    }
  });

  it("shows only announcements that are on, here, and not dismissed", async () => {
    const { cookie } = await person();
    const shown = await announce({ endsAt: new Date(Date.now() + 60_000) });
    await announce({ startsAt: new Date(Date.now() + 60_000) });
    await announce({ endsAt: new Date(Date.now() - 1) });
    await announce({ schoolId: "elsewhere" });
    const ids = async () => (await call(bundle, { cookie })).json.announcements.map((a: { id: string }) => a.id);
    expect(await ids()).toEqual([shown]);
    expect((await call(dismiss, { method: "POST", params: { id: shown }, cookie })).status).toBe(204);
    expect((await call(dismiss, { method: "POST", params: { id: shown }, cookie })).status).toBe(204);
    expect(await ids()).toEqual([]);
    expect(await (await getDb()).select().from(announcementDismissal)).toHaveLength(1);
  });

  it("falls back when something saved no longer makes sense", async () => {
    const { id, cookie } = await person({ prefs: { theme: "neon", accent: "plum", extra: 1 } });
    const db = await getDb();
    await db.insert(timetable).values({ userId: id, data: { old: true } });
    await db.insert(schoolConfig).values({ schoolId: "sghs", data: { terms: "?" }, settings: { importsPerDay: "lots" } });
    const parsed = bundleSchema.parse((await call(bundle, { cookie })).json);
    expect(parsed.timetable).toBeNull();
    expect(parsed.school).toEqual(sghs.defaults);
    expect(parsed.user.prefs).toMatchObject({ theme: "system", accent: "plum" });
  });
});

describe("being active", () => {
  it("is written once in a while, and each person counts once a day", async () => {
    const { id, cookie } = await person();
    const other = await person();
    for (let i = 0; i < 3; i++) await call(bundle, { cookie });
    await call(bundle, { cookie: other.cookie });
    await settled();
    const db = await getDb();
    const [{ lastActiveAt }] = await db.select().from(user).where(eq(user.id, id));
    expect(Date.now() - lastActiveAt!.getTime()).toBeLessThan(5000);
    expect((await db.select().from(dailyActive))[0].count).toBe(2);
    expect(await db.select().from(job)).toHaveLength(1);

    // Later the same day it's noted again, but nobody's counted twice.
    const earlier = new Date(Math.max(startOfDay().getTime(), Date.now() - 7 * 3_600_000));
    await db.update(user).set({ lastActiveAt: earlier }).where(eq(user.id, id));
    await call(bundle, { cookie });
    await settled();
    expect((await db.select().from(dailyActive))[0].count).toBe(2);
  });
});

describe("the profile", () => {
  const patch = (cookie: string, body: object) => call(patchProfile, { method: "PATCH", body, cookie });

  it("changes only what's sent", async () => {
    const { cookie } = await person({ yearGroup: null });
    expect((await patch(cookie, { name: "  Jo  ", yearGroup: 9 })).json.user).toMatchObject({ name: "Jo", yearGroup: 9 });
    expect((await patch(cookie, { prefs: { theme: "dark", clock24: true } })).json.user.prefs).toMatchObject({ theme: "dark", clock24: true, accent: "blue" });
    expect((await patch(cookie, { prefs: { accent: "moss" } })).json.user.prefs).toMatchObject({ theme: "dark", clock24: true, accent: "moss" });
    expect((await patch(cookie, {})).json.user).toMatchObject({ name: "Jo", yearGroup: 9 });
  });

  it("only takes year groups we have bells for", async () => {
    const { cookie } = await person({ yearGroup: null });
    expect((await patch(cookie, { yearGroup: 10 })).json.error).toEqual({ code: "bad_request", message: "We don't have Year 10's bell times yet." });
    expect((await patch(cookie, { yearGroup: 6 })).status).toBe(400);
  });

  it("takes this year's timetable to a new year group, and leaves an old one alone", async () => {
    const [year9] = sghs.defaults.schedules;
    const data = { ...sghs.defaults, schedules: [{ ...year9, yearGroups: [9, 10] }] };
    await (await getDb()).insert(schoolConfig).values({ schoolId: "sghs", data }).onConflictDoUpdate({ target: schoolConfig.schoolId, set: { data } });
    const saved = async (cookie: string) => bundleSchema.parse((await call(bundle, { cookie })).json).timetable;
    const thisYear = schoolYearFor(sghs.defaults, sydneyTime().date);

    const { cookie } = await person();
    const bystander = await person();
    for (const one of [cookie, bystander.cookie]) await call(putTimetable, { method: "PUT", body: { timetable: sampleTimetable(thisYear) }, cookie: one });
    expect((await patch(cookie, { yearGroup: 10, prefs: { yearCheckedFor: thisYear } })).json.user).toMatchObject({ yearGroup: 10, prefs: { yearCheckedFor: thisYear } });
    expect(await saved(cookie)).toEqual({ ...sampleTimetable(thisYear), yearGroup: 10 });
    expect(await saved(bystander.cookie)).toEqual(sampleTimetable(thisYear));

    const old = await person();
    await call(putTimetable, { method: "PUT", body: { timetable: sampleTimetable(thisYear - 1) }, cookie: old.cookie });
    await patch(old.cookie, { yearGroup: 10 });
    expect((await saved(old.cookie))?.yearGroup).toBe(9);
    expect((await patch(old.cookie, { yearGroup: 11 })).status).toBe(400);
  });

  it("can't be used to become an admin or anyone else", async () => {
    const { id, cookie } = await person();
    const reply = await patch(cookie, { name: "Jo", role: "admin", id: "x", email: "x@example.com", emailVerified: false, schoolId: "other", disabled: true });
    expect(reply.json.user).toMatchObject({ id, role: "student", name: "Jo" });
    const [row] = await (await getDb()).select().from(user).where(eq(user.id, id));
    expect(row).toMatchObject({ role: "student", schoolId: "sghs", disabled: false, emailVerified: true });
  });

  it("copes with characters Postgres won't keep", async () => {
    const { cookie } = await person();
    const reply = await call(patchProfile, { method: "PATCH", raw: '{"name":"J\\u0000o\\ud800"}', cookie });
    expect(reply.status).toBe(200);
    expect(reply.json.user.name).toBe("Jo\ufffd");
  });
});

describe("the timetable", () => {
  const save = (cookie: string, value: unknown) => call(putTimetable, { method: "PUT", body: { timetable: value }, cookie });

  it("is saved whole, and removed", async () => {
    const { id, cookie } = await person();
    expect((await save(cookie, sampleTimetable())).json.timetable).toEqual(sampleTimetable());
    const smaller = { ...sampleTimetable(), lessons: sampleTimetable().lessons.slice(0, 3) };
    expect((await save(cookie, smaller)).status).toBe(200);
    expect((await call(bundle, { cookie })).json.timetable.lessons).toHaveLength(3);
    expect((await call(deleteTimetable, { method: "DELETE", cookie })).status).toBe(204);
    expect((await call(deleteTimetable, { method: "DELETE", cookie })).status).toBe(204);
    expect(await (await getDb()).select().from(timetable).where(eq(timetable.userId, id))).toHaveLength(0);
  });

  it("has to fit the bells and make sense", async () => {
    const { cookie } = await person();
    const good = sampleTimetable();
    const [lesson] = good.lessons;
    const bad: [unknown, string | RegExp][] = [
      [{ ...good, lessons: [{ ...lesson, slotId: "9" }] }, '"9" isn\'t one of Year 9\'s periods.'],
      [{ ...good, yearGroup: 12 }, "We don't have Year 12's bell times yet."],
      [{ ...good, lessons: [lesson, lesson] }, "Two lessons share a slot."],
      [{ ...good, lessons: [{ ...lesson, subjectId: "ghost" }] }, "A lesson points at a subject that isn't there."],
      [{ ...good, subjects: "none" }, /subjects/],
      [null, /timetable/],
    ];
    for (const [value, message] of bad) {
      const reply = await save(cookie, value);
      expect(reply.status).toBe(400);
      expect(reply.json.error.message).toMatch(message);
    }
  });
});

describe("a timetable saved with class codes", () => {
  it("is put right the next time the app opens, with its tasks, and only once", async () => {
    const { cookie, id } = await person();
    const codes = { ...sampleTimetable(), subjects: sampleTimetable().subjects.map((s) => (s.id === "mathematics" ? { ...s, id: "ma-3", name: "Ma 3", short: "M3" } : s)), lessons: sampleTimetable().lessons.map((l) => (l.subjectId === "mathematics" ? { ...l, subjectId: "ma-3" } : l)) };
    expect((await call(putTimetable, { method: "PUT", body: { timetable: codes }, cookie })).status).toBe(200);
    await put(cookie, newTask({ subjectId: "ma-3" }));
    const other = await person();
    await put(other.cookie, newTask({ subjectId: "ma-3" }));

    const first = bundleSchema.parse((await call(bundle, { cookie })).json);
    expect(first.timetable?.subjects.find((s) => s.id === "mathematics")).toMatchObject({ name: "Mathematics", short: "MAT" });
    expect(first.timetable?.subjects.some((s) => s.name === "Ma 3")).toBe(false);
    expect(first.tasks).toEqual([newTask({ subjectId: "mathematics" })]);

    const db = await getDb();
    const [row] = await db.select().from(timetable).where(eq(timetable.userId, id));
    expect(row.data).toEqual(first.timetable);
    expect(bundleSchema.parse((await call(bundle, { cookie })).json)).toMatchObject({ timetable: first.timetable, tasks: first.tasks });
    expect(bundleSchema.parse((await call(bundle, { cookie: other.cookie })).json).tasks[0].subjectId).toBe("ma-3");
  });
});

describe("a period that's been removed", () => {
  it("doesn't stop a student who had a class in it from saving anything else", async () => {
    const { cookie } = await person();
    const save = (value: object) => call(putTimetable, { method: "PUT", body: { timetable: value }, cookie });
    const mine = sampleTimetable();
    expect((await save(mine)).status).toBe(200);

    const [year9] = sghs.defaults.schedules;
    const data = { ...sghs.defaults, schedules: [{ ...year9, slots: year9.slots.filter((slot) => slot.id !== "5") }] };
    await (await getDb()).insert(schoolConfig).values({ schoolId: "sghs", data }).onConflictDoUpdate({ target: schoolConfig.schoolId, set: { data } });

    const renamed = { ...mine, subjects: mine.subjects.map((s) => (s.id === "english" ? { ...s, name: "English (Ashby)" } : s)) };
    const reply = await save(renamed);
    expect(reply.status).toBe(200);
    expect((reply.json as { timetable: unknown }).timetable).toEqual(renamed);

    const stranger = await person();
    expect((await call(putTimetable, { method: "PUT", body: { timetable: mine }, cookie: stranger.cookie })).status).toBe(400);
  });
});

describe("tasks", () => {
  it("are created, changed and deleted", async () => {
    const { cookie } = await person();
    expect((await put(cookie, newTask())).json.task).toEqual(newTask());
    const done = newTask({ title: "Read chapter 5", doneAt: "2026-05-11T02:00:00.000Z", updatedAt: "2026-05-11T02:00:00.000Z" });
    expect((await put(cookie, done)).json.task).toEqual(done);
    expect((await call(deleteTask, { method: "DELETE", params: { id: ID }, cookie })).status).toBe(204);
    expect((await call(deleteTask, { method: "DELETE", params: { id: ID }, cookie })).status).toBe(204);
    expect((await call(deleteTask, { method: "DELETE", params: { id: "not-a-uuid" }, cookie })).status).toBe(204);
    expect((await call(bundle, { cookie })).json.tasks).toEqual([]);
  });

  it("keep the newest version, however they arrive", async () => {
    const { cookie } = await person();
    const newest = newTask({ title: "Newest", updatedAt: "2026-05-12T00:00:00.000Z" });
    await put(cookie, newest);
    const late = await put(cookie, newTask({ title: "Written earlier, sent later" }));
    expect(late).toMatchObject({ status: 200, json: { task: newest } });
    expect((await put(cookie, newest)).json.task).toEqual(newest);

    const versions = Array.from({ length: 12 }, (_, i) => newTask({ title: `Version ${i}`, updatedAt: `2026-06-01T00:00:${String(i).padStart(2, "0")}.000Z` }));
    await Promise.all([...versions].sort(() => Math.random() - 0.5).map((version) => put(cookie, version)));
    expect((await call(bundle, { cookie })).json.tasks[0].title).toBe("Version 11");
  });

  it("don't let a clock that runs fast win forever", async () => {
    const { cookie } = await person();
    const reply = await put(cookie, newTask({ updatedAt: "2099-01-01T00:00:00.000Z", doneAt: "2099-01-01T00:00:00.000Z" }));
    expect(Date.parse(reply.json.task.updatedAt)).toBeLessThanOrEqual(Date.now());
    expect(Date.parse(reply.json.task.doneAt)).toBeLessThanOrEqual(Date.now());
    const after = newTask({ title: "A real edit", updatedAt: new Date(Date.now() + 5).toISOString() });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect((await put(cookie, after)).json.task.title).toBe("A real edit");
  });

  it("belong to one person, even when someone else uses the same id", async () => {
    const [ann, ben] = [await person(), await person()];
    await put(ann.cookie, newTask({ title: "Ann's" }));
    const reply = await put(ben.cookie, newTask({ title: "Ben's", updatedAt: "2026-07-01T00:00:00.000Z" }));
    expect(reply.json.task.title).toBe("Ben's");
    expect((await call(bundle, { cookie: ann.cookie })).json.tasks.map((t: Task) => t.title)).toEqual(["Ann's"]);
    await call(deleteTask, { method: "DELETE", params: { id: ID }, cookie: ben.cookie });
    expect((await call(bundle, { cookie: ann.cookie })).json.tasks).toHaveLength(1);
  });

  it("have a limit, which doesn't get in the way of changing or deleting", async () => {
    const { id, cookie } = await person();
    const db = await getDb();
    const at = new Date("2026-05-01T00:00:00Z");
    await db.insert(task).values(Array.from({ length: MAX_TASKS }, (_, i) => ({ id: i ? crypto.randomUUID() : ID, userId: id, title: "x", createdAt: at, updatedAt: at })));
    expect((await put(cookie, newTask({ id: crypto.randomUUID() }))).json.error.code).toBe("conflict");
    expect((await put(cookie, newTask({ title: "Changed" }))).json.task.title).toBe("Changed");
    await call(deleteTask, { method: "DELETE", params: { id: ID }, cookie });
    expect((await put(cookie, newTask({ id: crypto.randomUUID() }))).status).toBe(200);
  });

  it("can't be filled with notes until the bundle is enormous", async () => {
    const { cookie } = await person();
    const long = "x".repeat(2000);
    const statuses = [];
    for (let i = 0; i < 52; i++) statuses.push((await put(cookie, newTask({ id: i ? crypto.randomUUID() : ID, notes: long }))).status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(MAX_NOTES_BYTES / 2000);
    expect(statuses.at(-1)).toBe(409);
    expect((await put(cookie, newTask({ notes: "" }))).json.task.notes).toBe("");
    expect((await put(cookie, newTask({ id: crypto.randomUUID(), notes: long }))).status).toBe(200);
  });

  it("are checked", async () => {
    const { cookie } = await person();
    const bad = [{ title: "" }, { title: "x".repeat(141) }, { due: "2026-02-30" }, { updatedAt: "yesterday" }, { createdAt: 5 }, { doneAt: "soon" }, { notes: "x".repeat(2001) }];
    for (const values of bad) expect((await put(cookie, { ...newTask(), ...values })).status, JSON.stringify(values).slice(0, 50)).toBe(400);
    expect((await put(cookie, newTask(), crypto.randomUUID())).status).toBe(400);
    expect((await put(cookie, newTask({ id: "nope" }))).status).toBe(400);
  });
});

describe("feedback", () => {
  it("is kept, up to a point", async () => {
    const { id, cookie } = await person();
    const send = () => call(sendFeedback, { method: "POST", body: { kind: "idea", message: "More dots", page: "/today", status: "done", userId: "someone-else" }, cookie });
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await send()).status);
    expect(statuses).toEqual([204, 204, 204, 204, 204, 429]);
    const rows = await (await getDb()).select().from(feedback);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ userId: id, schoolId: "sghs", status: "open", message: "More dots" });
  });
});

describe("leaving", () => {
  const fill = async () => {
    const someone = await person();
    const db = await getDb();
    await call(putTimetable, { method: "PUT", body: { timetable: sampleTimetable() }, cookie: someone.cookie });
    await put(someone.cookie, newTask());
    await call(sendFeedback, { method: "POST", body: { kind: "problem", message: "It broke" }, cookie: someone.cookie });
    await call(dismiss, { method: "POST", params: { id: await announce() }, cookie: someone.cookie });
    await db.insert(verification).values({ id: `v-${someone.id}`, identifier: "hashed", value: someone.id, expiresAt: new Date(Date.now() + 60_000) });
    await db.insert(importLog).values({ id: crypto.randomUUID(), schoolId: "sghs", userId: someone.id, status: "ok", counted: true, model: "m", costMicros: 5 });
    await settled();
    return someone;
  };

  it("gives a copy of everything first", async () => {
    const someone = await fill();
    await fill();
    const reply = await call(exportAccount, { cookie: someone.cookie });
    expect(reply.headers.get("content-disposition")).toContain("attachment");
    expect(reply.json).toMatchObject({
      account: { email: someone.email, school: "sghs" },
      timetable: { timetable: sampleTimetable() },
      tasks: [newTask()],
      feedback: [{ message: "It broke" }],
      dismissedAnnouncements: ["Assembly moved"],
      screenshotImports: [{ status: "ok" }],
    });
    expect(reply.json.signedInOn).toHaveLength(1);
    expect(reply.text).not.toMatch(/token|password"?:/i);
  });

  it("takes everything with it, and nobody else's", async () => {
    const someone = await fill();
    const other = await fill();
    expect((await call(deleteAccount, { method: "DELETE", body: {}, cookie: someone.cookie })).status).toBe(400);
    const reply = await call(deleteAccount, { method: "DELETE", body: { confirm: "DELETE" }, cookie: someone.cookie });
    expect(reply.status).toBe(204);
    expect(reply.headers.getSetCookie().some((line) => /session_token=;.*Max-Age=0/i.test(line))).toBe(true);
    expect((await call(bundle, { cookie: someone.cookie })).status).toBe(401);

    const db = await getDb();
    const everything = JSON.stringify(
      await Promise.all([user, session, timetable, task, feedback, announcementDismissal, importLog, verification].map((table) => db.select().from(table))),
    );
    expect(everything).not.toContain(someone.id);
    expect(everything).not.toContain(someone.email);
    expect((await db.select().from(importLog)).map((row) => row.userId)).toEqual(expect.arrayContaining([other.id, null]));
    expect((await call(bundle, { cookie: other.cookie })).json.tasks).toHaveLength(1);
  });
});

it("clears out what's old", async () => {
  const db = await getDb();
  const old = new Date(Date.now() - 400 * 86_400_000);
  const stale = await person({ emailVerified: false, createdAt: old });
  const keeper = await person({ createdAt: old });
  await db.update(session).set({ expiresAt: old }).where(eq(session.userId, keeper.id));
  await sessionFor(keeper.id);
  await db.insert(importLog).values({ id: "old", schoolId: "sghs", status: "ok", counted: true, model: "m", costMicros: 1, createdAt: old });
  await db.insert(dailyActive).values({ schoolId: "sghs", date: "2020-01-01", count: 3 });
  await tidy();
  expect((await db.select().from(user)).map(({ id }) => id)).toEqual([keeper.id]);
  expect(await db.select().from(session)).toHaveLength(1);
  expect(await db.select().from(importLog)).toHaveLength(0);
  expect(await db.select().from(dailyActive)).toHaveLength(0);
  expect(stale.id).toBeTruthy();
});
