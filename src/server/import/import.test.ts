import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/import/route";
import { GET as bundle } from "@/app/api/bundle/route";
import { IMPORT_MAX_BYTES, importResponseSchema, type AdminSettings } from "@/lib/api/contract";
import { sampleTimetable } from "@/lib/timetable/fixtures";
import { schoolYearFor } from "@/lib/timetable/engine";
import { sghs } from "@/lib/schools/sghs";
import { sydneyTime } from "@/lib/timetable/time";
import { getDb } from "@/server/db";
import { importLog, importMonth, schoolConfig, timetable, user } from "@/server/db/schema";
import { DEFAULT_SETTINGS } from "@/server/school";
import { monthOf } from "@/server/time";
import { ReadError, setReaderForTests, type Reader } from "./client";
import { costOf, highestCost, type Usage } from "./models";
import { call, person, withDatabase } from "@/test/server";
import type { Reading } from "./reading";

withDatabase();

const USAGE: Usage = { inputTokens: 13_000, cachedTokens: 0, cacheWriteTokens: 0, outputTokens: 4_500 };
const COST = costOf("gpt-6-luna", USAGE);
let png: Buffer;
beforeAll(async () => {
  png = await sharp({ create: { width: 1200, height: 700, channels: 3, background: "#111" } }).png().toBuffer();
});

const reading = (values: Partial<Reading> = {}): Reading => ({
  kind: "timetable",
  headers: [{ day: "mon", text: "MON 11 MonB", week: "B" }],
  more_weeks: false,
  cut_off: false,
  cells: (["mon", "tue", "wed", "thu", "fri"] as const).map((day) => ({ day, slot: "1", rail: "1", time: "8:55 AM to 9:55 AM", subject: "Science Yr9", teacher: "R FENWICK", room: "217", colour: "cyan" })),
  unclear: [],
  ...values,
});
const answer = (value: Reading = reading()): Reader => async () => ({ looks: [1, 2, 3].map((i) => ({ reading: value, colour: i < 3 })), usage: USAGE });
const reads = vi.fn<Reader>();
beforeEach(() => {
  reads.mockReset().mockImplementation(answer());
  setReaderForTests(reads);
});
afterEach(() => setReaderForTests(null));

const upload = (cookie: string, { image = png as Uint8Array | string | null, week }: { image?: Uint8Array | string | null; week?: string } = {}) => {
  const form = new FormData();
  if (image !== null) form.set("image", typeof image === "string" ? image : new File([new Uint8Array(image)], "timetable.png", { type: "image/png" }));
  if (week !== undefined) form.set("week", week);
  return call(POST, { method: "POST", path: "/api/import", raw: form, cookie });
};
const settings = async (values: Partial<AdminSettings>) => {
  const db = await getDb();
  const saved = { ...DEFAULT_SETTINGS, ...values };
  await db.insert(schoolConfig).values({ schoolId: "sghs", settings: saved }).onConflictDoUpdate({ target: schoolConfig.schoolId, set: { settings: saved } });
};
const rows = async () => (await getDb()).select().from(importLog);
const spent = async () => (await (await getDb()).select().from(importMonth))[0]?.spentMicros ?? 0;

describe("importing", () => {
  it("gives back a draft, saves nothing, and writes down only what it cost", async () => {
    const { id, cookie } = await person();
    const reply = await upload(cookie);
    expect(reply.status).toBe(200);
    const { draft, remainingToday } = importResponseSchema.parse(reply.json);
    expect(draft.week).toBe("B");
    expect(draft.lessons).toHaveLength(5);
    expect(draft.lessons[0]).toEqual({ weekday: 1, slotId: "1", subjectId: "science", teacher: "R Fenwick", room: "217" });
    expect(remainingToday).toBe(DEFAULT_SETTINGS.importsPerDay - 1);

    const db = await getDb();
    expect(await db.select().from(timetable)).toHaveLength(0);
    const [row] = await rows();
    expect(row).toMatchObject({ userId: id, status: "ok", errorCode: null, counted: true, model: "gpt-6-luna", inputTokens: 13_000, outputTokens: 4_500, costMicros: COST });
    expect(await spent()).toBe(COST);
    expect(JSON.stringify(row)).not.toMatch(/fenwick|science|217"/i);
    expect((await call(bundle, { cookie })).json.imports).toEqual({ enabled: true, remainingToday: 5 });
    // What OpenAI is told about who's asking.
    expect(reads.mock.calls[0][0].views).toHaveLength(3);
  });

  it("uses the week and the subjects it's told about", async () => {
    const { id, cookie } = await person();
    const mine = sampleTimetable(schoolYearFor(sghs.defaults, sydneyTime().date));
    mine.subjects = mine.subjects.map((subject) => (subject.id === "science" ? { ...subject, name: "Sci!", colour: 3 } : subject));
    await (await getDb()).insert(timetable).values({ userId: id, data: mine });
    reads.mockImplementation(answer(reading({ headers: [] })));
    const { draft } = (await upload(cookie, { week: "A" })).json;
    expect(draft).toMatchObject({ week: "A", issues: [], subjects: [{ id: "science", name: "Sci!", colour: 3 }] });
  });

  it("checks what's sent before spending anything", async () => {
    const { cookie } = await person();
    const cases: [Parameters<typeof upload>[1], string][] = [
      [{ image: null }, "bad_request"],
      [{ image: "just text" }, "bad_request"],
      [{ image: new Uint8Array() }, "bad_request"],
      [{ image: new TextEncoder().encode("%PDF-1.7".repeat(100)) }, "unreadable_image"],
      [{ week: "C" }, "bad_request"],
      [{ image: new Uint8Array(IMPORT_MAX_BYTES + 1) }, "too_large"],
      [{ image: new Uint8Array(IMPORT_MAX_BYTES + 50_000) }, "too_large"],
    ];
    for (const [value, code] of cases) expect((await upload(cookie, value)).json.error.code).toBe(code);
    expect((await call(POST, { method: "POST", body: { image: "x" }, cookie })).status).toBe(400);
    expect((await call(POST, { method: "POST", raw: "nonsense", headers: { "content-type": "multipart/form-data; boundary=x" }, cookie })).status).toBe(400);
    expect((await call(POST, { method: "POST" })).status).toBe(401);
    const newcomer = await person({ yearGroup: null });
    expect((await upload(newcomer.cookie)).json.error.message).toBe("Choose your year group first.");
    expect(reads).not.toHaveBeenCalled();
    expect(await rows()).toHaveLength(0);
  });
});

describe("when it doesn't work", () => {
  it.each([
    ["not_a_timetable", "not_a_timetable"],
    ["unreadable", "unreadable_image"],
  ] as const)("a picture that's %s uses up an import", async (kind, code) => {
    const { cookie } = await person();
    reads.mockImplementation(answer(reading({ kind, cells: [] })));
    expect(await upload(cookie)).toMatchObject({ status: 422, json: { error: { code } } });
    expect((await rows())[0]).toMatchObject({ status: "failed", errorCode: kind, counted: true, costMicros: COST });
    expect((await call(bundle, { cookie })).json.imports.remainingToday).toBe(5);
  });

  it("a timetable with nothing on it isn't a draft", async () => {
    const { cookie } = await person();
    reads.mockImplementation(answer(reading({ cells: [] })));
    expect((await upload(cookie)).json.error.code).toBe("unreadable_image");
  });

  it("trouble on our side doesn't, but what it cost still counts", async () => {
    const { cookie } = await person();
    reads.mockRejectedValueOnce(new ReadError("timeout", USAGE)).mockRejectedValueOnce(new ReadError("no_credit")).mockRejectedValueOnce(new Error("bug: R FENWICK"));
    for (let i = 0; i < 3; i++) expect(await upload(cookie)).toMatchObject({ status: 503, json: { error: { code: "unavailable" } } });
    expect((await rows()).map(({ status, errorCode, counted, costMicros }) => [status, errorCode, counted, costMicros]).sort()).toEqual([
      ["failed", "internal", false, 0],
      ["failed", "no_credit", false, 0],
      ["failed", "timeout", false, COST],
    ]);
    expect(await spent()).toBe(COST);
    expect((await upload(cookie)).json.remainingToday).toBe(5);
  });
});

describe("limits", () => {
  it("allows so many a day, starting again tomorrow", async () => {
    await settings({ importsPerDay: 2 });
    const { id, cookie } = await person();
    expect((await upload(cookie)).json.remainingToday).toBe(1);
    expect((await upload(cookie)).json.remainingToday).toBe(0);
    const third = await upload(cookie);
    expect(third).toMatchObject({ status: 429, json: { error: { code: "rate_limited" } } });
    expect(third.json.error.retryAfter).toBeLessThanOrEqual(25 * 3600);
    expect((await upload((await person()).cookie)).status).toBe(200);
    const db = await getDb();
    await db.update(importLog).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) }).where(eq(importLog.userId, id));
    expect((await upload(cookie)).status).toBe(200);
  });

  it("does one at a time for each person", async () => {
    let finish = () => {};
    reads.mockImplementation(async (request) => {
      await new Promise<void>((resolve) => (finish = resolve));
      return answer()(request);
    });
    const [one, two] = [await person(), await person()];
    const first = upload(one.cookie);
    await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(1));
    const finishFirst = finish;
    expect(await upload(one.cookie)).toMatchObject({ status: 409, json: { error: { code: "conflict" } } });
    const other = upload(two.cookie);
    await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(2));
    finishFirst();
    finish();
    expect((await first).status).toBe(200);
    expect((await other).status).toBe(200);
    reads.mockImplementation(answer());
    expect((await upload(one.cookie)).status).toBe(200);
  });

  it("never goes past the month's cap, however many arrive together", async () => {
    const views = [{ width: 1200, height: 700 }, { width: 1800, height: 1050 }, { width: 1800, height: 1050 }];
    const reserve = highestCost("gpt-6-luna", views);
    // Room for three at their dearest, and a bit.
    await settings({ monthlyCapCents: Math.ceil((reserve * 3.5) / 10_000) });
    const waiting: (() => void)[] = [];
    reads.mockImplementation(async (request) => {
      await new Promise<void>((resolve) => waiting.push(resolve));
      return answer()(request);
    });
    const people = await Promise.all(Array.from({ length: 10 }, () => person()));
    const statuses: number[] = [];
    const all = people.map(async ({ cookie }) => statuses.push((await upload(cookie)).status));
    // The three that got in are still being read while the other seven are turned away.
    await vi.waitFor(() => expect(statuses).toHaveLength(7), { timeout: 15_000, interval: 50 });
    expect(statuses).toEqual(Array(7).fill(503));
    expect(waiting).toHaveLength(3);
    waiting.forEach((resolve) => resolve());
    await Promise.all(all);
    expect(statuses.filter((status) => status === 200)).toHaveLength(3);
    expect(await spent()).toBe(COST * 3);
    // What was set aside but not spent is free again.
    reads.mockImplementation(answer());
    expect((await upload((await person()).cookie)).status).toBe(200);
  }, 20_000);

  it("stops for the month at the cap, and says so in the bundle", async () => {
    const { cookie } = await person();
    await (await getDb()).insert(importMonth).values({ schoolId: "sghs", month: monthOf(), spentMicros: 10_000_000 });
    expect(await upload(cookie)).toMatchObject({ status: 503, json: { error: { code: "imports_paused" } } });
    expect((await call(bundle, { cookie })).json.imports.enabled).toBe(false);
    expect(reads).not.toHaveBeenCalled();
  });

  it("can be switched off", async () => {
    await settings({ importsEnabled: false });
    const { cookie } = await person();
    expect((await upload(cookie)).json.error).toMatchObject({ code: "imports_paused", message: expect.stringContaining("switched off") });
    expect((await call(bundle, { cookie })).json.imports.enabled).toBe(false);
  });

  it("writes off one that died part-way, at the most it could have cost", async () => {
    const { id, cookie } = await person();
    const db = await getDb();
    const stuck = (ago: number) => db.insert(importLog).values({ id: crypto.randomUUID(), schoolId: "sghs", userId: id, status: "running", counted: true, model: "m", costMicros: 7_000, createdAt: new Date(Date.now() - ago) });
    await stuck(6 * 60_000);
    expect((await upload(cookie)).status).toBe(200);
    expect(await spent()).toBe(7_000 + COST);
    expect((await rows()).map(({ errorCode }) => errorCode)).toContain("abandoned");
    await stuck(60_000);
    expect((await upload(cookie)).status).toBe(409);
  });

  it("can't be reset by deleting the account", async () => {
    const { id, cookie } = await person();
    await upload(cookie);
    const db = await getDb();
    await db.delete(user).where(eq(user.id, id));
    expect(await spent()).toBe(COST);
    expect((await rows())[0].userId).toBeNull();
  });

  it("stops a script that keeps failing", async () => {
    const { cookie } = await person();
    const statuses = [];
    for (let i = 0; i < 22; i++) statuses.push((await upload(cookie, { image: null })).status);
    expect(statuses.slice(0, 20)).toEqual(Array(20).fill(400));
    expect(statuses.slice(20)).toEqual([429, 429]);
  });
});

it("isn't offered in production until there's a key", async () => {
  setReaderForTests(null);
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BETTER_AUTH_SECRET", "for-development-only-not-a-real-secret-at-all");
  const { importingWorks } = await import("./client");
  expect(importingWorks()).toBe(false);
  vi.unstubAllEnvs();
  expect(importingWorks()).toBe(true);
});
