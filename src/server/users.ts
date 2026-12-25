import "server-only";
import { prefsSchema, type Prefs, type User } from "@/lib/api/contract";
import type { user } from "./db/schema";
import { adminEmails } from "./env";

type UserRow = typeof user.$inferSelect;

/** Prefs saved by an older version of the app are filled in, and anything that no longer makes sense goes back to its default. */
export const prefsFrom = (saved: unknown): Prefs => {
  const values = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  const valid = Object.entries(prefsSchema.shape).flatMap(([key, field]) => {
    const parsed = field.safeParse(values[key]);
    return parsed.success ? [[key, parsed.data]] : [];
  });
  return prefsSchema.parse(Object.fromEntries(valid));
};

/** ADMIN_EMAILS counts as soon as the address is verified, and stops counting when it's taken off the list. */
export const isOwner = (person: Pick<UserRow, "email" | "emailVerified">) =>
  person.emailVerified && adminEmails().has(person.email.toLowerCase());

export const roleOf = (person: Pick<UserRow, "email" | "emailVerified" | "role">): "student" | "admin" =>
  person.role === "admin" || isOwner(person) ? "admin" : "student";

type Shown = Pick<UserRow, "id" | "name" | "email" | "emailVerified" | "role" | "yearGroup" | "prefs" | "createdAt">;

export const toUser = (row: Shown): User => ({
  id: row.id,
  name: row.name,
  email: row.email,
  emailVerified: row.emailVerified,
  role: roleOf(row),
  yearGroup: row.yearGroup ?? null,
  prefs: prefsFrom(row.prefs),
  createdAt: row.createdAt.toISOString(),
});
