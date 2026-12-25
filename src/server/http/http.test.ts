import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as authRoute } from "@/app/api/auth/[...all]/route";
import { GET as overview } from "@/app/api/admin/overview/route";
import { GET as bundle } from "@/app/api/bundle/route";
import { PATCH as patchProfile } from "@/app/api/profile/route";
import { DELETE as deleteTimetable, PUT as putTimetable } from "@/app/api/timetable/route";
import { errorSchema } from "@/lib/api/contract";
import { isTrustedOrigin } from "@/server/auth/origins";
import { withStrictTls } from "@/server/db";
import { emailWorks } from "@/server/email";
import { resetEmail } from "@/server/email/templates";
import { log } from "@/server/log";
import { midnight, monthOf, startOfDay, startOfMonth } from "@/server/time";
import { sydneyTime } from "@/lib/timetable/time";
import { call, person, withDatabase } from "@/test/server";
import { consume } from "./rate-limit";
import { route } from "./route";

withDatabase();
afterEach(() => vi.unstubAllEnvs());

describe("where requests may come from", () => {
  it("only lets our own pages change things", async () => {
    const { cookie } = await person();
    for (const origin of [null, "null", "https://evil.example", "https://sghs.synchron.work.evil.example", "http://sghs.synchron.work", "https://sghs.synchron.work/path"]) {
      const reply = await call(deleteTimetable, { method: "DELETE", cookie, origin });
      expect(reply, String(origin)).toMatchObject({ status: 403, json: { error: { code: "forbidden" } } });
    }
    for (const origin of ["http://localhost:3000", "http://localhost:3102", "https://sghs.synchron.work"]) {
      expect((await call(deleteTimetable, { method: "DELETE", cookie, origin })).status).toBe(204);
    }
  });

  it("trusts this deployment on Vercel, and not localhost, in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://sghs.synchron.work/");
    vi.stubEnv("VERCEL_URL", "synchron-abc123.vercel.app");
    vi.stubEnv("VERCEL_BRANCH_URL", "synchron-git-idea.vercel.app");
    expect(isTrustedOrigin("https://sghs.synchron.work")).toBe(true);
    expect(isTrustedOrigin("https://synchron-abc123.vercel.app")).toBe(true);
    expect(isTrustedOrigin("https://synchron-git-idea.vercel.app")).toBe(true);
    expect(isTrustedOrigin("https://someone-else.vercel.app")).toBe(false);
    expect(isTrustedOrigin("http://localhost:3000")).toBe(false);
  });
});

describe("what's in a request", () => {
  it("has to be sensible JSON of a sensible size", async () => {
    const { cookie } = await person();
    const send = (raw: BodyInit, headers = {}) => call(patchProfile, { method: "PATCH", raw, cookie, headers });
    for (const raw of ["", "{", "[]", "null", '"text"', new Uint8Array([0xff, 0xfe])]) {
      const reply = await send(raw);
      expect(reply.status).toBe(400);
      expect(errorSchema.safeParse(reply.json).success).toBe(true);
    }
    expect((await send(JSON.stringify({ name: "x".repeat(20_000) }))).json.error.code).toBe("too_large");
    // One that lies about its length, or doesn't say.
    const endless = new ReadableStream({ pull: (controller) => controller.enqueue(new Uint8Array(4096).fill(32)) });
    expect((await send(endless)).status).toBe(413);
    expect((await call(putTimetable, { method: "PUT", raw: '{"timetable":{"__proto__":{"x":1}}}', cookie })).status).toBe(400);
  });

  it("can't smuggle anything in an address", async () => {
    const seen = route({ access: "public" }, async ({ params }) => ({ params }));
    expect((await call(seen, { params: { id: "../../x" } })).status).toBe(404);
    expect((await call(seen, { params: { id: "x".repeat(65) } })).status).toBe(404);
  });
});

describe("when things go wrong", () => {
  it("says nothing about how the server works", async () => {
    const shown = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("SHOW_LOGS", "1");
    const broken = route({ access: "public" }, async () => {
      throw new Error("select * from user where email = 'jess@example.com'");
    });
    const reply = await call(broken, { path: "/api/broken" });
    expect(reply).toMatchObject({ status: 500, json: { error: { code: "internal" } } });
    expect(reply.text).not.toMatch(/select|jess/);
    expect(shown).toHaveBeenCalledOnce();
    expect(shown.mock.calls[0][0]).not.toMatch(/jess/);
    shown.mockRestore();
  });

  it("tells an outage from a bug", async () => {
    const down = route({ access: "public" }, async () => {
      throw new Error("Failed query", { cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) });
    });
    expect(await call(down)).toMatchObject({ status: 503, json: { error: { code: "unavailable", retryAfter: 30 } } });
  });

  it("refuses to run in production without a database, a secret or a way to send email", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("BETTER_AUTH_SECRET", "too short");
    expect(emailWorks()).toBe(false);
    const { authSecret } = await import("@/server/env");
    expect(() => authSecret()).toThrow(/BETTER_AUTH_SECRET/);
    vi.resetModules();
    const shared = globalThis as { __synchronDb?: unknown };
    const kept = shared.__synchronDb;
    delete shared.__synchronDb;
    vi.stubEnv("DATABASE_URL", "");
    try {
      const { getDb } = await import("@/server/db");
      await expect(getDb()).rejects.toThrow(/DATABASE_URL isn't set/);
    } finally {
      shared.__synchronDb = kept;
    }
  });

  it("keeps values out of the log", () => {
    vi.stubEnv("SHOW_LOGS", "1");
    const shown = vi.spyOn(console, "error").mockImplementation(() => {});
    const cause = Object.assign(new Error('duplicate key (email)=(jess@example.com)'), { code: "23505", constraint: "user_email_unique", detail: "jess@example.com" });
    log.error("test", new Error("Failed query: insert ... params: jess@example.com", { cause }));
    expect(shown.mock.calls[0][0]).toContain("23505");
    expect(shown.mock.calls[0][0]).not.toContain("jess");
    shown.mockRestore();
  });
});

describe("limits", () => {
  it("hold when requests arrive together, then start again", async () => {
    const verdicts = await Promise.all(Array.from({ length: 20 }, () => consume("test", "someone", { max: 7, seconds: 60 })));
    expect(verdicts.filter(({ allowed }) => allowed)).toHaveLength(7);
    expect(verdicts.at(-1)!.retryAfter).toBeGreaterThan(50);
    expect((await consume("test", "someone else", { max: 7, seconds: 60 })).allowed).toBe(true);
    expect((await consume("blink", "someone", { max: 1, seconds: 0.05 })).allowed).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect((await consume("blink", "someone", { max: 1, seconds: 0.05 })).allowed).toBe(true);
  });

  it("stop a script that won't stop", async () => {
    const { cookie } = await person();
    const quick = route({ access: "user" }, async () => ({ ok: true }));
    let last = await call(quick, { cookie });
    for (let i = 0; i < 245 && last.status === 200; i++) last = await call(quick, { cookie });
    expect(last).toMatchObject({ status: 429, json: { error: { code: "rate_limited" } } });
    expect(Number(last.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

it("keeps students out of the admin pages", async () => {
  const { cookie } = await person();
  expect((await call(overview, { cookie })).json.error.code).toBe("forbidden");
  expect((await call(overview)).status).toBe(401);
});

it("passes on a session that's been renewed", async () => {
  const { id, cookie } = await person();
  const { getDb } = await import("@/server/db");
  const { session } = await import("@/server/db/schema");
  const { eq } = await import("drizzle-orm");
  await (await getDb()).update(session).set({ expiresAt: new Date(Date.now() + 10 * 86_400_000) }).where(eq(session.userId, id));
  const reply = await call(bundle, { cookie });
  expect(reply.headers.getSetCookie().join()).toMatch(/session_token=.*Max-Age=2592000/i);
  expect((await call(authRoute, { path: "/api/auth/get-session", cookie })).json.user.id).toBe(id);
});

it("knows when a Sydney day starts, whatever the season", () => {
  expect(midnight("2027-01-15").toISOString()).toBe("2027-01-14T13:00:00.000Z");
  expect(midnight("2027-07-15").toISOString()).toBe("2027-07-14T14:00:00.000Z");
  for (const date of ["2027-04-04", "2027-04-05", "2026-10-04", "2026-10-05"]) {
    expect(sydneyTime(midnight(date))).toEqual({ date, minutes: 0 });
  }
  const now = new Date("2027-01-31T13:30:00Z");
  expect(monthOf(now)).toBe("2027-02");
  expect(startOfDay(now).toISOString()).toBe("2027-01-31T13:00:00.000Z");
  expect(startOfMonth(now).toISOString()).toBe("2027-01-31T13:00:00.000Z");
});

it("writes emails that can't be broken out of", () => {
  const email = resetEmail('https://x.example/?a=1&b="><script>');
  expect(email.html).not.toContain("<script>");
  expect(email.text).toContain("https://x.example/?a=1&b=");
});

it("asks for certificates to be checked", () => {
  expect(withStrictTls("postgresql://u:p@h/db?sslmode=require&channel_binding=require")).toBe("postgresql://u:p@h/db?sslmode=verify-full&channel_binding=require");
  expect(withStrictTls("postgresql://u:p@localhost/db")).toBe("postgresql://u:p@localhost/db");
});
