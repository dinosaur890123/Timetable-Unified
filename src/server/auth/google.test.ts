import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/auth/[...all]/route";
import { GET as bundle } from "@/app/api/bundle/route";
import { getDb } from "@/server/db";
import { account, schoolConfig, session, user } from "@/server/db/schema";
import { DEFAULT_SETTINGS } from "@/server/school";
import { Browser, person, withDatabase } from "@/test/server";

process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";

withDatabase();
afterEach(() => vi.unstubAllGlobals());

type Profile = { sub?: string; email?: string; email_verified?: boolean; name?: string };

/** Goes through the whole thing, with a stand-in for the one request the server makes to Google. */
const signInWithGoogle = async (browser: Browser, profile: Profile = {}) => {
  const started = await browser.call(POST, { method: "POST", path: "/api/auth/sign-in/social", body: { provider: "google", callbackURL: "/today", newUserCallbackURL: "/welcome", errorCallbackURL: "/sign-in" } });
  expect(started.status).toBe(200);
  const url = new URL(started.json.url);
  expect(url.origin).toBe("https://accounts.google.com");
  expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/auth/callback/google");
  expect(url.searchParams.get("scope")!.split(" ").sort()).toEqual(["email", "openid", "profile"]);

  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: "https://accounts.google.com",
    aud: process.env.GOOGLE_CLIENT_ID,
    iat: now,
    exp: now + 3600,
    sub: "google-1",
    email: "sam@example.com",
    email_verified: true,
    name: "Sam",
    picture: "https://lh3.googleusercontent.com/a/face",
    nonce: url.searchParams.get("nonce") ?? undefined,
    ...profile,
  };
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const id_token = `${part({ alg: "RS256", kid: "k" })}.${part(claims)}.c2ln`;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    expect(String(input)).toBe("https://oauth2.googleapis.com/token");
    return Response.json({ access_token: "secret-access", refresh_token: "secret-refresh", id_token, expires_in: 3600, token_type: "Bearer", scope: "openid email profile" });
  });
  return browser.call(GET, { path: `/api/auth/callback/google?code=abc&state=${url.searchParams.get("state")}` });
};
const errorIn = (location: string | null) => new URL(location!, "http://localhost:3000").searchParams.get("error");
const users = async () => (await getDb()).select().from(user);

describe("signing in with Google", () => {
  it("makes an account, keeping only what we need", async () => {
    const browser = new Browser();
    const reply = await signInWithGoogle(browser, { name: "S".repeat(60) });
    expect(reply.headers.get("location")).toBe("/welcome");
    expect((await browser.call(bundle)).json.user).toMatchObject({ email: "sam@example.com", emailVerified: true, role: "student", name: "S".repeat(40) });
    const [saved] = await users();
    expect(saved).toMatchObject({ image: null, schoolId: "sghs" });
    const [link] = await (await getDb()).select().from(account);
    expect(link).toMatchObject({ providerId: "google", accessToken: null, refreshToken: null, idToken: null });

    expect((await signInWithGoogle(new Browser())).headers.get("location")).toBe("/today");
    expect(await users()).toHaveLength(1);
  });

  it("joins an account that has confirmed the same address", async () => {
    const { id } = await person({ email: "sam@example.com" });
    await signInWithGoogle(new Browser());
    expect(await users()).toHaveLength(1);
    expect((await (await getDb()).select().from(account))[0].userId).toBe(id);
  });

  it("takes the place of a sign-up nobody confirmed, so nobody can lie in wait with someone's address", async () => {
    const { id } = await person({ email: "sam@example.com", emailVerified: false });
    const browser = new Browser();
    await signInWithGoogle(browser);
    const [only, ...others] = await users();
    expect(others).toHaveLength(0);
    expect(only.id).not.toBe(id);
    expect((await browser.call(bundle)).status).toBe(200);
  });

  it("doesn't trust an address Google hasn't confirmed", async () => {
    await person({ email: "sam@example.com" });
    const browser = new Browser();
    const reply = await signInWithGoogle(browser, { email_verified: false });
    expect(errorIn(reply.headers.get("location"))).toBeTruthy();
    expect((await browser.call(bundle)).status).toBe(401);
    expect(await (await getDb()).select().from(account)).toHaveLength(0);
  });

  it("respects sign-ups being closed, but still lets people in who already have an account", async () => {
    const db = await getDb();
    await db.insert(schoolConfig).values({ schoolId: "sghs", settings: { ...DEFAULT_SETTINGS, signupsEnabled: false } });
    const reply = await signInWithGoogle(new Browser());
    expect(errorIn(reply.headers.get("location"))).toBe("SIGNUPS_CLOSED");
    expect(await users()).toHaveLength(0);
    await person({ email: "sam@example.com" });
    expect((await signInWithGoogle(new Browser())).headers.get("location")).toBe("/today");
  });

  it("turns away an account that's been switched off", async () => {
    await person({ email: "sam@example.com", disabled: true });
    const db = await getDb();
    await db.delete(session);
    const browser = new Browser();
    expect(errorIn((await signInWithGoogle(browser)).headers.get("location"))).toBe("ACCOUNT_DISABLED");
    expect(await db.select().from(session)).toHaveLength(0);
  });

  it("makes someone an admin only through ADMIN_EMAILS", async () => {
    process.env.ADMIN_EMAILS = " Sam@Example.com , other@example.com";
    const browser = new Browser();
    await signInWithGoogle(browser);
    expect((await browser.call(bundle)).json.user.role).toBe("admin");
    expect((await browser.call(GET, { path: "/api/auth/get-session" })).json.user.role).toBe("admin");
    delete process.env.ADMIN_EMAILS;
    expect((await browser.call(bundle)).json.user.role).toBe("student");
    expect((await users())[0].role).toBe("student");
  });
});

it("doesn't take a Google token straight from a browser", async () => {
  const reply = await new Browser().call(POST, { method: "POST", path: "/api/auth/sign-in/social", body: { provider: "google", idToken: { token: "x.y.z" } } });
  expect(reply.status).toBeGreaterThanOrEqual(400);
  expect(await (await getDb()).select().from(user).where(eq(user.email, "sam@example.com"))).toHaveLength(0);
});
