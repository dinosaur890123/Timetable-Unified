import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/auth/[...all]/route";
import { GET as authOptions } from "@/app/api/auth-options/route";
import { GET as bundle } from "@/app/api/bundle/route";
import { settled } from "@/server/background";
import { getDb } from "@/server/db";
import { account, rateLimit, schoolConfig, session, user, verification } from "@/server/db/schema";
import { outbox } from "@/server/email";
import { DEFAULT_SETTINGS, rememberSettings } from "@/server/school";
import { Browser, linkTo, person, withDatabase } from "@/test/server";

withDatabase();

const EMAIL = "jess@example.com";
const PASSWORD = "correct horse battery";
const post = (browser: Browser, path: string, body: unknown, extra = {}) => browser.call(POST, { method: "POST", path: `/api/auth${path}`, body, ...extra });
const open = (browser: Browser, url: URL) => browser.call(GET, { path: url.pathname + url.search });
const signUp = async (browser: Browser, values: Record<string, unknown> = {}) => {
  const reply = await post(browser, "/sign-up/email", { name: "Jess", email: EMAIL, password: PASSWORD, callbackURL: "/welcome", ...values });
  await settled();
  return reply;
};
const signIn = (browser: Browser, password = PASSWORD, email = EMAIL) => post(browser, "/sign-in/email", { email, password });
const isSignedIn = async (browser: Browser) => (await browser.call(bundle)).status === 200;
const findUser = async (email = EMAIL) => {
  const db = await getDb();
  return (await db.select().from(user).where(eq(user.email, email)))[0];
};

describe("signing up", () => {
  it("goes from form to app in one browser", async () => {
    const browser = new Browser();
    const reply = await signUp(browser);
    expect(reply.status).toBe(200);
    expect(reply.json.token).toBeNull();
    expect(await isSignedIn(browser)).toBe(false);
    expect(await signIn(browser)).toMatchObject({ status: 403, json: { code: "EMAIL_NOT_VERIFIED" } });

    expect(outbox).toHaveLength(1);
    const opened = await open(browser, linkTo(EMAIL));
    expect(opened.status).toBe(302);
    expect(opened.headers.get("location")).toBe("/welcome");
    const mine = await browser.call(bundle);
    expect(mine.json.user).toMatchObject({ name: "Jess", email: EMAIL, emailVerified: true, role: "student", yearGroup: null });

    await post(browser, "/sign-out", {});
    expect(await isSignedIn(browser)).toBe(false);
    expect((await signIn(browser)).status).toBe(200);
    expect(await isSignedIn(browser)).toBe(true);
  });

  it("asks for the password when the link is opened somewhere else", async () => {
    await signUp(new Browser());
    const phone = new Browser();
    const opened = await open(phone, linkTo(EMAIL));
    expect(opened.headers.get("location")).toBe("http://localhost:3000/sign-in?confirm=1");
    expect(await isSignedIn(phone)).toBe(false);
    expect((await findUser()).emailVerified).toBe(false);

    expect((await signIn(phone, "not the password")).status).toBe(401);
    expect((await findUser()).emailVerified).toBe(false);
    expect((await signIn(phone)).status).toBe(200);
    expect(await isSignedIn(phone)).toBe(true);
  });

  it("doesn't let someone get in with an address that isn't theirs, even if its owner opens the link", async () => {
    process.env.ADMIN_EMAILS = EMAIL;
    const stranger = new Browser("198.51.100.1");
    await signUp(stranger, { password: "stranger's password" });
    const owner = new Browser();
    await open(owner, linkTo(EMAIL));
    expect(await signIn(stranger, "stranger's password")).toMatchObject({ status: 403 });
    expect((await findUser()).emailVerified).toBe(false);

    // The owner signs up themselves: the stranger's attempt is replaced, and its link is dead.
    const strangersLink = linkTo(EMAIL);
    await signUp(owner);
    expect((await open(stranger, strangersLink)).headers.get("location")).toContain("error=INVALID_TOKEN");
    await open(owner, linkTo(EMAIL));
    expect((await signIn(stranger, "stranger's password")).status).toBe(401);
    expect((await owner.call(bundle)).json.user.role).toBe("admin");
  });

  it("answers the same for a new address and a taken one", async () => {
    const browser = new Browser();
    const fresh = await signUp(browser, { email: "new@example.com" });
    await person({ email: "taken@example.com" });
    const taken = await signUp(new Browser(), { email: "taken@example.com" });
    const shape = (reply: typeof fresh) => ({
      status: reply.status,
      keys: Object.keys(reply.json.user),
      user: { ...reply.json.user, id: reply.json.user.id.length, email: "", createdAt: "", updatedAt: "" },
      cookies: reply.headers.getSetCookie().map((line) => line.replace(/=[^;]+/, "")),
    });
    expect(shape(taken)).toEqual(shape(fresh));
    expect(outbox.at(-1)).toMatchObject({ to: "taken@example.com", subject: "You already have a Synchron account" });
    expect(outbox.at(-1)!.text).toContain("http://localhost:3000/sign-in");
  });

  it("can't be used to set a role, a school or anything else", async () => {
    const browser = new Browser();
    const reply = await signUp(browser, { role: "admin", schoolId: "other", disabled: false, emailVerified: true, yearGroup: undefined, id: "chosen" });
    expect(reply.status).toBe(200);
    expect(await findUser()).toMatchObject({ role: "student", schoolId: "sghs", disabled: false, emailVerified: false, yearGroup: null });
    expect((await findUser()).id).not.toBe("chosen");
    for (const field of [{ yearGroup: 9 }, { prefs: { theme: "dark" } }, { lastActiveAt: "2027-01-01" }, { image: "https://example.com/x.png" }]) {
      expect((await signUp(new Browser(), { email: "b@example.com", ...field })).status).toBe(400);
    }
    expect(await findUser("b@example.com")).toBeUndefined();
  });

  it("turns down bad names, addresses and passwords", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ password: "short" }, "PASSWORD_TOO_SHORT"],
      [{ password: "x".repeat(129) }, "PASSWORD_TOO_LONG"],
      [{ email: "nope" }, "INVALID_EMAIL"],
      [{ name: "   " }, "INVALID_NAME"],
      [{ name: "x".repeat(41) }, "INVALID_NAME"],
      [{ name: { $ne: null } }, "INVALID_NAME"],
    ];
    for (const [values, code] of cases) expect((await signUp(new Browser(), values)).json).toMatchObject({ code });
    expect(outbox).toHaveLength(0);
  });

  it("stops when sign-ups are switched off, for everyone", async () => {
    await (await getDb()).insert(schoolConfig).values({ schoolId: "sghs", settings: { ...DEFAULT_SETTINGS, signupsEnabled: false } });
    expect(await signUp(new Browser())).toMatchObject({ status: 403, json: { code: "SIGNUPS_CLOSED" } });
    rememberSettings("sghs", { ...DEFAULT_SETTINGS, signupsEnabled: false });
    expect((await new Browser().call(authOptions)).json).toEqual({ google: false, signups: false });
    rememberSettings("sghs", DEFAULT_SETTINGS);
  });

  it("limits how many emails one address can be sent", async () => {
    const statuses = [];
    for (let i = 0; i < 8; i++) statuses.push((await post(new Browser(`198.51.100.${i}`), "/request-password-reset", { email: "Victim@Example.com", redirectTo: "/reset-password" })).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429, 429]);
  });
});

describe("signing in", () => {
  const verified = async () => {
    const browser = new Browser();
    await signUp(browser);
    await open(browser, linkTo(EMAIL));
    return browser;
  };

  it("gives the same answer for a wrong password and nobody at all", async () => {
    await verified();
    const wrong = await signIn(new Browser(), "wrong password");
    const nobody = await signIn(new Browser(), PASSWORD, "nobody@example.com");
    expect(wrong.status).toBe(401);
    expect(nobody).toMatchObject({ status: 401, json: wrong.json });
  });

  it("slows down guessing one address, without locking its owner out", async () => {
    await verified();
    const guesser = new Browser("198.51.100.9");
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await signIn(guesser, `guess number ${i}`)).status);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(statuses.slice(10)).toEqual([429, 429]);
    expect((await signIn(new Browser("203.0.113.50"))).status).toBe(200);
  }, 20_000);

  it("turns away an account that's been switched off, and only after the right password", async () => {
    const browser = await verified();
    const db = await getDb();
    await db.update(user).set({ disabled: true }).where(eq(user.email, EMAIL));
    // Even a session that slipped through is no use.
    expect(await isSignedIn(browser)).toBe(false);
    expect((await browser.call(GET, { path: "/api/auth/get-session" })).json).toBeNull();
    expect((await signIn(new Browser(), "wrong password")).status).toBe(401);
    expect(await signIn(new Browser())).toMatchObject({ status: 403, json: { code: "ACCOUNT_DISABLED" } });
  });

  it("keeps no IP address, and nothing readable about one", async () => {
    await verified();
    const db = await getDb();
    const [saved] = await db.select().from(session);
    expect(saved.ipAddress).toBeNull();
    expect(JSON.stringify(await db.select().from(rateLimit))).not.toMatch(/203\.0\.113|jess/);
  });

  it("sets cookies scripts can't read", async () => {
    const reply = await (async () => {
      await verified();
      return signIn(new Browser());
    })();
    const cookie = reply.headers.getSetCookie().find((line) => line.includes("session_token"))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(reply.headers.get("cache-control")).toContain("no-store");
  });
});

describe("forgetting a password", () => {
  const reset = async (browser: Browser) => {
    await post(browser, "/request-password-reset", { email: EMAIL, redirectTo: "/reset-password" });
    await settled();
    const opened = await open(browser, linkTo(EMAIL));
    return new URL(opened.headers.get("location")!, "http://localhost:3000").searchParams.get("token")!;
  };

  it("works once, and signs everyone else out", async () => {
    const laptop = new Browser();
    await signUp(laptop);
    await open(laptop, linkTo(EMAIL));
    expect(await isSignedIn(laptop)).toBe(true);

    const phone = new Browser();
    const older = await reset(phone);
    const token = await reset(phone);
    const db = await getDb();
    expect(JSON.stringify(await db.select().from(verification))).not.toContain(token);

    expect((await post(phone, "/reset-password", { newPassword: "short", token })).status).toBe(400);
    expect((await post(phone, "/reset-password", { newPassword: "a brand new one", token })).status).toBe(200);
    expect(await isSignedIn(laptop)).toBe(false);
    expect((await post(phone, "/reset-password", { newPassword: "another new one", token })).status).toBe(400);
    expect((await post(phone, "/reset-password", { newPassword: "another new one", token: older })).status).toBe(400);
    expect((await signIn(phone)).status).toBe(401);
    expect((await signIn(phone, "a brand new one")).status).toBe(200);
  });

  it("also confirms the address, which is how an owner takes it back", async () => {
    await signUp(new Browser("198.51.100.1"), { password: "stranger's password" });
    const owner = new Browser();
    const token = await reset(owner);
    await post(owner, "/reset-password", { newPassword: PASSWORD, token });
    expect((await signIn(new Browser(), "stranger's password")).status).toBe(401);
    expect((await signIn(owner)).status).toBe(200);
  });

  it("says the same thing about an address nobody has", async () => {
    await signUp(new Browser());
    const known = await post(new Browser(), "/request-password-reset", { email: EMAIL, redirectTo: "/reset-password" });
    const unknown = await post(new Browser(), "/request-password-reset", { email: "nobody@example.com", redirectTo: "/reset-password" });
    expect(unknown).toMatchObject({ status: known.status, json: known.json });
    const before = outbox.length;
    await settled();
    expect(outbox.slice(before).every(({ to }) => to === EMAIL)).toBe(true);
  });

  it("only sends people back to our own pages", async () => {
    await signUp(new Browser());
    for (const redirectTo of ["https://evil.example", "//evil.example", "/\\evil.example"]) {
      expect((await post(new Browser(), "/request-password-reset", { email: EMAIL, redirectTo })).status).toBe(403);
    }
  });
});

describe("changing a password", () => {
  it("signs out everywhere else, whatever the page asks for", async () => {
    const laptop = new Browser();
    await signUp(laptop);
    await open(laptop, linkTo(EMAIL));
    const phone = new Browser();
    await signIn(phone);
    const reply = await post(phone, "/change-password", { currentPassword: PASSWORD, newPassword: "a brand new one", revokeOtherSessions: false });
    expect(reply.status).toBe(200);
    expect(await isSignedIn(laptop)).toBe(false);
    expect(await isSignedIn(phone)).toBe(true);
  });
});

describe("the doors that stay shut", () => {
  it("has no other way to change an account", async () => {
    const someone = await person();
    const browser = new Browser();
    for (const path of ["/update-user", "/delete-user", "/change-email", "/link-social", "/unlink-account", "/get-access-token", "/refresh-token", "/update-session", "/error", "/admin/set-role"]) {
      const reply = await browser.call(POST, { method: "POST", path: `/api/auth${path}`, body: { role: "admin", name: "x", newEmail: "x@example.com" }, cookie: someone.cookie });
      expect(reply.status, path).toBe(404);
    }
    expect(await findUser(someone.email)).toMatchObject({ role: "student", name: "Test Person" });
  });

  it("ignores requests from other sites", async () => {
    const someone = await person();
    const reply = await new Browser().call(POST, { method: "POST", path: "/api/auth/sign-out", body: {}, cookie: someone.cookie, origin: "https://evil.example" });
    expect(reply.status).toBe(403);
  });

  it("won't read a huge form", async () => {
    expect((await signUp(new Browser(), { name: "x".repeat(20_000) })).status).toBe(413);
  });

  it("builds links for our own hosts, never for whatever the request claims", async () => {
    await post(new Browser(), "/sign-up/email", { name: "Jess", email: EMAIL, password: PASSWORD }, { headers: { host: "evil.example" } });
    await settled();
    expect(linkTo(EMAIL).host).toBe("localhost:3000");
    await post(new Browser(), "/request-password-reset", { email: EMAIL, redirectTo: "/reset-password" }, { headers: { host: "localhost:3000", "x-forwarded-host": "evil.example" } });
    await settled();
    expect(linkTo(EMAIL).host).toBe("localhost:3000");
  });
});

it("never stores a password as it was typed", async () => {
  await signUp(new Browser());
  const db = await getDb();
  const [saved] = await db.select().from(account);
  expect(saved.password).not.toContain(PASSWORD);
  expect(saved.password!.length).toBeGreaterThan(100);
});

afterEach(() => {
  delete process.env.ADMIN_EMAILS;
});
