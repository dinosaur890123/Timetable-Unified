import "server-only";
import { headers } from "next/headers";
import { readSession, type CurrentUser } from "./auth/session";

/** Who's signed in, for pages that decide something on the server, such as sending someone to the right place. */
export const currentUser = async (): Promise<CurrentUser | null> => (await readSession(new Headers(await headers()))).user;
