import "server-only";
import { Resend } from "resend";
import { siteFor } from "../auth/origins";
import { ConfigError, emailFrom, isProduction, resendKey } from "../env";
import { log } from "../log";
import { resetEmail, signUpNoticeEmail, verifyEmail, type Email } from "./templates";

/** Emails go through Resend. Without a key, development prints them to the console and production refuses to pretend. */

const RESTING_MS = 60_000;
let failedAt = 0;

/**
 * Whether it's worth promising someone an email. After a send fails this is false for a minute for everybody, so a page
 * can say so without that giving away whose address has an account.
 */
export const emailWorks = () => {
  if (isProduction() && !resendKey()) {
    log.error("email", new ConfigError("RESEND_API_KEY isn't set, so nobody can confirm an address or reset a password."));
    return false;
  }
  return Date.now() - failedAt > RESTING_MS;
};

export const sendVerification = (user: { email: string }, url: string) => send(user.email, verifyEmail(url));
export const sendPasswordReset = (user: { email: string }, url: string) => send(user.email, resetEmail(url));
export const sendSignUpNotice = (user: { email: string }, request: Request | undefined) => send(user.email, signUpNoticeEmail(siteFor(request)));

/** What tests would have received. */
export const outbox: (Email & { to: string })[] = [];

const send = async (to: string, email: Email) => {
  if (process.env.NODE_ENV === "test") {
    outbox.push({ to, ...email });
    return;
  }
  const key = resendKey();
  if (!key) {
    if (isProduction()) throw new ConfigError("RESEND_API_KEY isn't set.");
    console.info(`\n--- Email to ${to}: ${email.subject}\n${email.text}\n---\n`);
    return;
  }
  try {
    const { error } = await withTimeout(new Resend(key).emails.send({ from: emailFrom(), to, ...email }), 10_000);
    if (error) throw new EmailError(error.name);
  } catch (error) {
    failedAt = Date.now();
    throw error;
  }
};

/** Carries Resend's reason, such as `daily_quota_exceeded`, into the log. */
class EmailError extends Error {
  name = "EmailError";
  constructor(readonly code: string) {
    super("Resend didn't accept the email");
  }
}

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> => {
  let timer: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new EmailError("timeout")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};
