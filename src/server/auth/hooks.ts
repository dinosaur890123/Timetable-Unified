import "server-only";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { verifyJWT } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schoolForHost } from "@/lib/schools";
import { getDb } from "../db";
import { user, verification } from "../db/schema";
import { emailWorks } from "../email";
import { cleanText } from "../http/body";
import { consume, type Rule } from "../http/rate-limit";
import { getSettings } from "../school";
import { roleOf } from "../users";
import { protocol } from "./origins";

/**
 * What we add around Better Auth's own routes.
 *
 * Confirming an address: the link alone isn't enough, because anyone can sign up with someone else's address and a
 * password of their own, then wait for them (or their school's link scanner) to open it. That would hand over an account
 * whose password a stranger knows, and an admin's account if the address is in ADMIN_EMAILS. So the link only works in
 * the browser that signed up, where it signs them straight in. Anywhere else it asks them to sign in, and the right
 * password finishes the job. Someone who never signed up can't get past that, except by resetting the password, which
 * locks the stranger out.
 */

export const SIGNUPS_CLOSED = { code: "SIGNUPS_CLOSED", message: "New sign-ups are closed at the moment." };

/** Signed cookies. `SIGNED_UP` holds the new account's id, `CONFIRMING` the token from the link. */
const SIGNED_UP = "synchron.signed_up";
const CONFIRMING = "synchron.confirming";
const cookie = (maxAge: number) => ({ httpOnly: true, sameSite: "lax", secure: protocol() === "https", path: "/api/auth", maxAge }) as const;

/** For one address, whatever IP it comes from. */
const EMAILS: Rule = { max: 6, seconds: 3600 };
const GUESSES: Rule = { max: 100, seconds: 3600 };
/** For one address from one IP, so someone guessing doesn't quickly lock out the person it belongs to. */
const GUESSES_HERE: Rule = { max: 10, seconds: 600 };

const emailSchema = z.email().max(254).toLowerCase();
const signUpSchema = z.object({
  name: z.string().transform(cleanText).pipe(z.string().trim().min(1, "Add your name.").max(40, "Use a shorter name, up to 40 characters.")),
  email: emailSchema,
  password: z.string().min(8, "Use at least 8 characters for your password.").max(128, "Use a shorter password, up to 128 characters."),
});

export const beforeAuth = createAuthMiddleware(async (ctx) => {
  switch (ctx.path) {
    case "/sign-up/email": {
      const { signupsEnabled } = await getSettings(schoolForHost(ctx.headers?.get("host")).id);
      if (!signupsEnabled) throw new APIError("FORBIDDEN", SIGNUPS_CLOSED);
      if (ctx.body?.image !== undefined) throw new APIError("BAD_REQUEST", { code: "FIELD_NOT_ALLOWED", message: "Pictures aren't supported." });
      const parsed = signUpSchema.safeParse(ctx.body);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const field = issue.path[0];
        throw new APIError("BAD_REQUEST", {
          code: field === "password" ? (issue.code === "too_big" ? "PASSWORD_TOO_LONG" : "PASSWORD_TOO_SHORT") : field === "name" ? "INVALID_NAME" : "INVALID_EMAIL",
          message: field === "email" ? "Check your email address." : issue.message,
        });
      }
      await allowEmailTo(parsed.data.email);
      await removeUnverified(parsed.data.email);
      return { context: { body: { name: parsed.data.name, email: parsed.data.email } } };
    }

    case "/request-password-reset":
    case "/send-verification-email": {
      const email = emailSchema.safeParse(ctx.body?.email);
      if (!email.success) throw new APIError("BAD_REQUEST", { code: "INVALID_EMAIL", message: "Check your email address." });
      await allowEmailTo(email.data);
      return { context: { body: { email: email.data } } };
    }

    case "/sign-in/email": {
      const email = emailSchema.safeParse(ctx.body?.email);
      if (!email.success) return; // Better Auth turns it down
      const ip = ctx.headers?.get("x-forwarded-for") ?? "";
      const verdicts = await Promise.all([consume("guess-here", `${email.data} ${ip}`, GUESSES_HERE), consume("guess", email.data, GUESSES)]);
      const blocked = verdicts.find((verdict) => !verdict.allowed);
      if (blocked) throw tooMany(blocked.retryAfter);

      const token = await ctx.getSignedCookie(CONFIRMING, ctx.context.secret);
      const confirming = token ? await readToken(token, ctx.context.secret) : null;
      if (confirming?.email !== email.data) return;
      const found = await ctx.context.internalAdapter.findUserByEmail(email.data, { includeAccounts: true });
      const hash = found?.accounts.find((account) => account.providerId === "credential")?.password;
      if (!found || found.user.emailVerified || found.user.id !== confirming.userId || !hash) return;
      const password = typeof ctx.body?.password === "string" ? ctx.body.password.slice(0, 128) : "";
      if (!(await ctx.context.password.verify({ hash, password }))) return;
      await markVerified(found.user.id);
      ctx.setCookie(CONFIRMING, "", cookie(0));
      return;
    }

    case "/verify-email": {
      const token = typeof ctx.query?.token === "string" ? ctx.query.token : "";
      const confirming = await readToken(token, ctx.context.secret);
      if (!confirming) return; // expired or made up: Better Auth sends them back with ?error=
      const found = await ctx.context.internalAdapter.findUserByEmail(confirming.email);
      if (!found || found.user.id !== confirming.userId || found.user.emailVerified) return;
      if ((await ctx.getSignedCookie(SIGNED_UP, ctx.context.secret)) === found.user.id) return;
      await ctx.setSignedCookie(CONFIRMING, token, ctx.context.secret, cookie(3600));
      return ctx.redirect(new URL("/sign-in?confirm=1", ctx.context.baseURL).href);
    }

    // Google can bring someone new, and that's decided inside a transaction, where asking the database again could deadlock.
    case "/callback/:id":
      await getSettings(schoolForHost(ctx.headers?.get("host")).id);
      return;

    // Whoever knew the old password may still be signed in somewhere.
    case "/change-password":
      return { context: { body: { revokeOtherSessions: true } } };
  }
});

export const afterAuth = createAuthMiddleware(async (ctx) => {
  const returned = ctx.context.returned as { user?: Record<string, unknown> } | null | undefined;
  switch (ctx.path) {
    case "/sign-up/email": {
      if (!returned?.user || isAPIError(returned)) return;
      // The same few fields and the same cookie whether the account is new or was there already, so it can't be told apart.
      const { id, name, email, createdAt } = returned.user;
      await ctx.setSignedCookie(SIGNED_UP, String(id), ctx.context.secret, cookie(24 * 3600));
      return ctx.json({ token: null, user: { id, name, email, emailVerified: false, image: null, createdAt, updatedAt: createdAt } });
    }

    case "/verify-email": {
      const userId = ctx.request && justVerified.get(ctx.request);
      if (!userId || (await ctx.getSignedCookie(SIGNED_UP, ctx.context.secret)) !== userId) return;
      const person = await ctx.context.internalAdapter.findUserById(userId);
      const session = person && (await ctx.context.internalAdapter.createSession(userId));
      if (!session) return;
      await setSessionCookie(ctx, { session, user: person });
      ctx.setCookie(SIGNED_UP, "", cookie(0));
      return;
    }

    case "/get-session": {
      const person = returned?.user as { email: string; emailVerified: boolean; role: "student" | "admin"; disabled: boolean } | undefined;
      if (!person || isAPIError(returned)) return;
      if (person.disabled) return ctx.json(null);
      const role = roleOf(person);
      return role === person.role ? undefined : ctx.json({ ...returned, user: { ...person, role } });
    }
  }
});

const tooMany = (retryAfter: number) =>
  new APIError(
    "TOO_MANY_REQUESTS",
    { code: "TOO_MANY_REQUESTS", message: `Too many tries. Wait ${retryAfter < 90 ? "a minute" : `${Math.ceil(retryAfter / 60)} minutes`} and try again.` },
    { "Retry-After": String(retryAfter), "X-Retry-After": String(retryAfter) },
  );

/** Checked and counted the same way whether or not the address has an account. */
const allowEmailTo = async (email: string) => {
  if (!emailWorks()) throw new APIError("SERVICE_UNAVAILABLE", { code: "EMAIL_UNAVAILABLE", message: "We can't send emails right now. Try again a bit later." });
  const { allowed, retryAfter } = await consume("email", email, EMAILS);
  if (!allowed) throw tooMany(retryAfter);
};

const tokenSchema = z.object({ email: z.email().toLowerCase(), userId: z.string().min(1), updateTo: z.undefined().optional() });
const readToken = async (token: string, secret: string) => tokenSchema.safeParse(await verifyJWT(token, secret)).data ?? null;

/** An account nobody has confirmed has never been signed in to, so there's nothing in it to lose, and it can't be allowed to hold the address. */
export const removeUnverified = async (email: string) => {
  const db = await getDb();
  await db.delete(user).where(and(eq(user.email, email.toLowerCase()), eq(user.emailVerified, false)));
};

const markVerified = async (userId: string) => {
  const db = await getDb();
  await db.update(user).set({ emailVerified: true, updatedAt: new Date() }).where(and(eq(user.id, userId), eq(user.emailVerified, false)));
};

/**
 * Any other reset links still waiting stop working. And they got this one by email and chose the password themselves,
 * which proves as much as confirming the address would.
 */
export const finishReset = async (userId: string) => {
  const db = await getDb();
  await db.delete(verification).where(eq(verification.value, userId));
  await markVerified(userId);
};

/** Set as Better Auth confirms an address, and read a moment later by afterAuth for the same request. */
const justVerified = new WeakMap<Request, string>();
export const verifiedJustNow = (request: Request | undefined, userId: string) => {
  if (request) justVerified.set(request, userId);
};
