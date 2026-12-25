import "server-only";
import { getAuth } from "./index";
import { roleOf } from "../users";

/** Whoever is signed in, as the database has them right now. */
export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: "student" | "admin";
  yearGroup: number | null;
  prefs: unknown;
  schoolId: string;
  lastActiveAt: Date | null;
  createdAt: Date;
  sessionId: string;
};

/**
 * Looks the session up every time instead of trusting a cached copy, so signing someone out or turning their account off
 * works at once. `setCookies` has to go back to the browser: it's how a session that's in use stays alive.
 */
export const readSession = async (headers: Headers): Promise<{ user: CurrentUser | null; setCookies: string[] }> => {
  const auth = await getAuth();
  const result = await auth.api.getSession({ headers, returnHeaders: true });
  const setCookies = result.headers?.getSetCookie() ?? [];
  const found = result.response;
  // Nobody gets a session without a verified address, so this only matters if that ever changes by accident.
  if (!found || found.user.disabled || !found.user.emailVerified) return { user: null, setCookies };
  const { user, session } = found;
  const role = roleOf({ email: user.email, emailVerified: user.emailVerified, role: user.role === "admin" ? "admin" : "student" });
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      role,
      yearGroup: user.yearGroup ?? null,
      prefs: user.prefs,
      schoolId: user.schoolId,
      lastActiveAt: user.lastActiveAt ?? null,
      createdAt: user.createdAt,
      sessionId: session.id,
    },
    setCookies,
  };
};

/** For when the account has just gone and there's no session left to end. */
export const clearSessionCookies = async (headers: Headers): Promise<Headers> => {
  const auth = await getAuth();
  const { headers: cleared } = await auth.api.signOut({ headers, returnHeaders: true });
  const result = new Headers();
  for (const cookie of cleared.getSetCookie()) result.append("Set-Cookie", cookie);
  return result;
};
