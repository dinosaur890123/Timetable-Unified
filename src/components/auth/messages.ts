import type { Problem } from "./client";

export type Field = "name" | "email" | "password";
/** What to tell someone, and the field it's about if there is one. */
export type Message = { text: string; field?: Field; action?: "sign-in" | "reset" };

export const MAX_NAME = 40;
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;

const wait = (seconds: number) => {
  if (seconds <= 0) return "Wait a minute, then try again.";
  if (seconds < 100) return `Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
  return `Try again in ${Math.ceil(seconds / 60)} minutes.`;
};

/** Plain words for a failed request: what happened and what to do about it. */
export const explain = ({ code, status, retryAfter }: Problem, online = true): Message => {
  if (status === 429) return { text: `Too many tries. ${wait(retryAfter)}` };
  if (!online) return { text: "You’re offline. Connect to the internet, then try again." };
  switch (code) {
    case "NO_CONNECTION": return { text: "We couldn’t reach Synchron. Check your connection, then try again." };
    case "INVALID_EMAIL_OR_PASSWORD": return { text: "That email and password don’t match.", field: "password" };
    case "INVALID_EMAIL": return { text: "That email doesn’t look right.", field: "email" };
    case "PASSWORD_TOO_SHORT": return { text: `Use at least ${MIN_PASSWORD} characters.`, field: "password" };
    case "PASSWORD_TOO_LONG": return { text: `Use ${MAX_PASSWORD} characters or fewer.`, field: "password" };
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL": return { text: "That email already has an account.", field: "email", action: "sign-in" };
    case "EMAIL_ALREADY_VERIFIED": return { text: "That email is already confirmed. You can sign in.", action: "sign-in" };
    case "INVALID_NAME": return { text: `Use up to ${MAX_NAME} characters.`, field: "name" };
    case "ACCOUNT_DISABLED": return { text: "This account has been turned off. If that seems wrong, email synchron.work@gmail.com." };
    case "NOT_SET_UP": return { text: "Synchron isn’t fully set up yet. Try again later." };
    case "EMAIL_UNAVAILABLE": return { text: "We can’t send emails right now. Try again a bit later." };
  }
  return { text: "Something went wrong at our end. Try again in a minute." };
};

/** Better Auth's ways of saying no one can sign up, and ours. */
export const signupsAreClosed = ({ code }: Problem) => /SIGN[_-]?UPS?\b|SIGN[_-]?UPS?_.*(DISABLED|CLOSED|OFF)/i.test(code);

/** Google sends people back to /sign-in with `?error=` when it doesn't work out. */
export const explainGoogle = (code: string): Message => {
  if (/account_not_linked|unable_to_link/i.test(code)) return { text: "That email already has an account with a password. Sign in with it instead." };
  if (/account_disabled/i.test(code)) return explain({ code: "ACCOUNT_DISABLED", status: 403, retryAfter: 0 });
  if (/sign_?up/i.test(code)) return { text: "Sign-ups are closed at the moment, so there’s no account to sign in to." };
  return { text: "Google sign-in didn’t finish. Try again, or use your email." };
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** What's wrong with one field before it's sent, or nothing. `signingIn` skips rules that only matter for a new password. */
export const checkField = (field: Field, value: string, signingIn = false): string | undefined => {
  if (field === "name") {
    if (!value.trim()) return "Enter your first name.";
    if (value.trim().length > MAX_NAME) return `Use up to ${MAX_NAME} characters.`;
  }
  if (field === "email") {
    if (!value.trim()) return "Enter your email.";
    if (!EMAIL.test(value.trim())) return "That email doesn’t look right.";
  }
  if (field === "password") {
    if (!value) return signingIn ? "Enter your password." : "Choose a password.";
    if (!signingIn && value.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
    if (value.length > MAX_PASSWORD) return `Use ${MAX_PASSWORD} characters or fewer.`;
  }
};
