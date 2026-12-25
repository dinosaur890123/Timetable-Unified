import { execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { settled } from "@/server/background";
import { getDb } from "@/server/db";
import { session, user } from "@/server/db/schema";
import { outbox } from "@/server/email";
import { authSecret } from "@/server/env";

/**
 * Calls the real route handlers against a real Postgres. By default that's PGlite, in memory. With TEST_DATABASE_URL set
 * (a server where databases can be created) each test file gets a database of its own there instead, which also shows
 * what happens when requests really do run at the same time.
 */

export const ORIGIN = "http://localhost:3000";

const TABLES = "user, session, account, verification, timetable, task, feedback, school_config, announcement, announcement_dismissal, import_log, import_month, audit, daily_active, rate_limit, job";

export const withDatabase = () => {
  const server = process.env.TEST_DATABASE_URL;
  const name = `synchron_test_${randomBytes(6).toString("hex")}`;
  const onServer = async (statement: string) => {
    const client = new pg.Client({ connectionString: server });
    await client.connect();
    await client.query(statement).finally(() => client.end());
  };
  beforeAll(async () => {
    if (server) {
      await onServer(`create database ${name}`);
      process.env.DATABASE_URL = Object.assign(new URL(server), { pathname: `/${name}` }).href;
      execFileSync("node", ["scripts/migrate.mjs"], { env: { ...process.env, VERCEL: "1" } });
    }
    await getDb();
  }, 30_000);
  beforeEach(async () => {
    await settled();
    const db = await getDb();
    await db.execute(sql.raw(`truncate ${TABLES.split(", ").map((table) => `"${table}"`).join(", ")}`));
    outbox.length = 0;
  });
  afterAll(async () => {
    await settled();
    if (!server) return;
    const db = (await getDb()) as unknown as { $client: pg.Pool };
    await db.$client.end();
    await onServer(`drop database ${name} with (force)`);
  });
};

type Handler = (request: Request, segment: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Options = {
  method?: string;
  path?: string;
  body?: unknown;
  raw?: BodyInit;
  headers?: Record<string, string>;
  cookie?: string;
  origin?: string | null;
  params?: Record<string, string>;
  ip?: string;
};

export type Reply = { status: number; json: any; headers: Headers; text: string }; // eslint-disable-line @typescript-eslint/no-explicit-any

export const call = async (handler: unknown, { method = "GET", path = "/", body, raw, headers = {}, cookie, origin = ORIGIN, params = {}, ip = "203.0.113.7" }: Options = {}): Promise<Reply> => {
  const all = new Headers({ host: "localhost:3000", "x-forwarded-for": ip, ...headers });
  if (cookie) all.set("cookie", cookie);
  if (origin && method !== "GET") all.set("origin", origin);
  if (body !== undefined) all.set("content-type", "application/json");
  const request = new Request(`${ORIGIN}${path}`, { method, headers: all, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)), duplex: "half" } as RequestInit);
  const response = await (handler as Handler)(request, { params: Promise.resolve(params) });
  const text = await response.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: response.status, json, headers: response.headers, text };
};

/** Carries cookies from reply to request, the way one browser would. */
export class Browser {
  private readonly jar = new Map<string, string>();
  constructor(readonly ip = "203.0.113.7") {}
  get cookie() {
    return [...this.jar].map(([name, value]) => `${name}=${value}`).join("; ");
  }
  async call(handler: unknown, options: Options = {}) {
    const reply = await call(handler, { cookie: this.cookie, ip: this.ip, ...options });
    for (const line of reply.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at);
      const value = pair.slice(at + 1);
      if (!value || attributes.some((attribute) => /max-age=0$/i.test(attribute.trim()))) this.jar.delete(name);
      else this.jar.set(name, value);
    }
    return reply;
  }
}

type Person = { id: string; email: string; cookie: string };
let made = 0;

/** Someone already signed in, without going through sign-up each time. */
export const person = async (values: Partial<typeof user.$inferInsert> = {}): Promise<Person> => {
  const db = await getDb();
  const id = `person-${++made}`;
  const email = values.email ?? `${id}@example.com`;
  await db.insert(user).values({ id, name: "Test Person", email, emailVerified: true, schoolId: "sghs", yearGroup: 9, ...values });
  return { id, email, cookie: await sessionFor(id) };
};

export const sessionFor = async (userId: string): Promise<string> => {
  const db = await getDb();
  const token = randomBytes(24).toString("hex");
  await db.insert(session).values({ id: randomBytes(12).toString("hex"), token, userId, expiresAt: new Date(Date.now() + 30 * 86_400_000) });
  const signature = createHmac("sha256", authSecret()).update(token).digest("base64");
  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
};

export const admin = (values: Partial<typeof user.$inferInsert> = {}) => person({ role: "admin", ...values });

/** The link in the last email to someone. */
export const linkTo = (email: string): URL => {
  const last = outbox.findLast(({ to }) => to === email);
  const link = /https?:\/\/\S+/.exec(last?.text ?? "")?.[0];
  if (!link) throw new Error(`No email to ${email}`);
  return new URL(link);
};
