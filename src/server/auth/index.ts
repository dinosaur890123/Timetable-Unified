import "server-only";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { APIError, isAPIError } from "better-auth/api";
import { schoolForHost } from "@/lib/schools";
import { getDb, type Db } from "../db";
import * as schema from "../db/schema";
import { authSecret, googleCredentials, isProduction } from "../env";
import { sendPasswordReset, sendSignUpNotice, sendVerification } from "../email";
import { background } from "../background";
import { consume } from "../http/rate-limit";
import { log } from "../log";
import { settingsReadWithin } from "../school";
import { allowedHosts, protocol, trustedOrigins } from "./origins";
import { afterAuth, beforeAuth, finishReset, removeUnverified, SIGNUPS_CLOSED, verifiedJustNow } from "./hooks";

const HOUR = 3600;
const DAY = 24 * HOUR;

/** Better Auth routes we don't use. What isn't there can't be misused. */
const UNUSED = [
  "/update-user", // PATCH /api/profile, which checks what it's given
  "/delete-user", // DELETE /api/account
  "/delete-user/callback",
  "/change-email",
  "/link-social",
  "/unlink-account",
  "/list-accounts",
  "/account-info",
  "/get-access-token",
  "/refresh-token",
  "/update-session",
  "/error", // ours is /sign-in?error=
  "/ok",
];

const create = (db: Db) => {
  const google = googleCredentials();
  return betterAuth({
    appName: "Synchron",
    secret: authSecret(),
    basePath: "/api/auth",
    // Links in emails and Google's return address are built from the host in the request, but only when it's one of ours.
    baseURL: { allowedHosts: allowedHosts(), protocol: protocol(), fallback: trustedOrigins()[0] },
    trustedOrigins: trustedOrigins(),
    disabledPaths: UNUSED,
    telemetry: { enabled: false },
    database: drizzleAdapter(db, { provider: "pg", schema, transaction: true }),

    user: {
      // `input: false` is what stops someone signing up as an admin: these can't be set through any auth route.
      additionalFields: {
        schoolId: { type: "string", required: true, input: false, defaultValue: "" },
        role: { type: "string", required: true, input: false, defaultValue: "student" },
        yearGroup: { type: "number", required: false, input: false },
        prefs: { type: "json", required: false, input: false },
        disabled: { type: "boolean", required: true, input: false, defaultValue: false },
        lastActiveAt: { type: "date", required: false, input: false },
      },
    },

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: HOUR / 2,
      // Sent after the response, so how long it takes doesn't say whether the address has an account.
      sendResetPassword: async ({ user, url }) => background("email.reset", () => sendPasswordReset(user, url)),
      onPasswordReset: async ({ user }) => finishReset(user.id),
      onExistingUserSignUp: async ({ user }, request) => background("email.notice", () => sendSignUpNotice(user, request)),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: false,
      autoSignInAfterVerification: false, // afterAuth does it, in the browser that signed up
      expiresIn: DAY,
      sendVerificationEmail: async ({ user, url }) => background("email.verify", () => sendVerification(user, url)),
      afterEmailVerification: async (user, request) => verifiedJustNow(request, user.id),
    },

    socialProviders: google
      ? {
          google: {
            ...google,
            prompt: "select_account",
            requireEmailVerification: true,
            disableIdTokenSignIn: true,
            mapProfileToUser: async (profile) => {
              // Google has proved whose address this is, so a sign-up with it that nobody ever confirmed doesn't get to stand in the way.
              if (profile.email_verified) await removeUnverified(profile.email);
              return { name: tidyName(profile.name, profile.email), image: undefined };
            },
          },
        }
      : {},
    account: {
      // No trusted providers: an account is only joined to an existing one when both sides have verified the address.
      accountLinking: { enabled: true, trustedProviders: [], allowDifferentEmails: false },
      updateAccountOnSignIn: false,
    },

    session: { expiresIn: 30 * DAY, updateAge: DAY, cookieCache: { enabled: false } },
    verification: { storeIdentifier: "hashed" },

    rateLimit: {
      enabled: true,
      // Per IP and route. A whole school can share one IP, so these allow a class signing up together and stop a flood.
      // Guessing a password or filling someone's inbox is limited per address in beforeAuth. The ones that send an email
      // are tighter, because the free plan at Resend sends 100 a day for everybody.
      window: 60,
      max: 120,
      customRules: {
        "/get-session": false,
        "/sign-in/email": { window: 60, max: 60 },
        "/sign-in/social": { window: 60, max: 60 },
        "/sign-up/email": { window: HOUR, max: 60 },
        "/request-password-reset": { window: HOUR, max: 20 },
        "/send-verification-email": { window: HOUR, max: 30 },
        "/reset-password": { window: 600, max: 60 },
        "/change-password": { window: 600, max: 60 },
      },
      customStorage: {
        consume: (key, rule) => consume("ip", key, { max: rule.max, seconds: rule.window }),
      },
    },

    advanced: {
      // On is the default, except under test, where it would be skipped without a word.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      useSecureCookies: protocol() === "https",
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] }, // Vercel sets it and throws away whatever the client sent
      database: { joins: true, validateSchema: !isProduction() },
    },

    hooks: { before: beforeAuth, after: afterAuth },
    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            const school = schoolForHost(context?.headers?.get("host") ?? context?.request?.headers.get("host"));
            // beforeAuth has only just read this, outside the transaction we're in now. If it somehow hasn't, nobody gets in.
            if (!settingsReadWithin(school.id, 60_000)?.signupsEnabled) throw new APIError("FORBIDDEN", SIGNUPS_CLOSED);
            return { data: { ...user, name: tidyName(user.name, user.email), image: null, schoolId: school.id, role: "student", disabled: false } };
          },
        },
      },
      session: {
        create: {
          before: async (session, context) => {
            const person = await context?.context.internalAdapter.findUserById(session.userId);
            if (!person || (person as { disabled?: boolean }).disabled) {
              throw new APIError("FORBIDDEN", { code: "ACCOUNT_DISABLED", message: "This account has been turned off. Talk to whoever runs Synchron at your school." });
            }
            // Where someone signed in from is none of our business. What they signed in with helps them spot a device that isn't theirs.
            return { data: { ...session, ipAddress: null, userAgent: session.userAgent?.slice(0, 200) ?? null } };
          },
        },
      },
      account: {
        create: { before: async (account) => ({ data: { ...account, ...NO_TOKENS } }) },
        update: { before: async (account) => ({ data: { ...account, ...NO_TOKENS } }) },
      },
    },

    // The page explains what went wrong from ?error=. Better Auth's own error page looks nothing like ours.
    onAPIError: {
      errorURL: "/sign-in",
      // A wrong password isn't news. Only what broke is worth a line.
      onError: (error) => {
        if (!isAPIError(error) || error.statusCode >= 500) log.error("auth", error);
      },
    },
    logger: {
      level: "error",
      log: (_level, message, ...details) =>
        log.error("auth", details.find((detail) => detail instanceof Error) ?? null, { about: String(message).replace(/\S+@\S+/g, "[address]").slice(0, 200) }),
    },
  });
};

const NO_TOKENS = { accessToken: null, refreshToken: null, idToken: null, accessTokenExpiresAt: null, refreshTokenExpiresAt: null };

/** The app allows 40 characters. A Google account can have a longer name, or none. */
const tidyName = (name: string | undefined, email: string) =>
  (name ?? "").replace(/\p{Cc}/gu, "").trim().slice(0, 40).trim() || email.split("@")[0].slice(0, 40);

export type Auth = ReturnType<typeof create>;

let auth: { db: Db; instance: Auth } | null = null;

/** Made on first use, so importing this file needs neither a database nor any environment variables. */
export const getAuth = async (): Promise<Auth> => {
  const db = await getDb();
  if (auth?.db !== db) auth = { db, instance: create(db) };
  return auth.instance;
};
