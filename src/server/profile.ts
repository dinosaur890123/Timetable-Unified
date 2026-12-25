import "server-only";
import { eq, sql } from "drizzle-orm";
import type { ProfilePatch, User } from "@/lib/api/contract";
import { supportedYears } from "@/lib/timetable/engine";
import type { CurrentUser } from "./auth/session";
import type { Db } from "./db";
import { user } from "./db/schema";
import { ApiError } from "./http/errors";
import { getSchoolData } from "./timetables";
import { toUser } from "./users";

export const updateProfile = async (db: Db, person: CurrentUser, patch: ProfilePatch): Promise<User> => {
  const { name, yearGroup, prefs } = patch;
  if (yearGroup !== undefined && yearGroup !== person.yearGroup) {
    const years = supportedYears(await getSchoolData(db, person.schoolId));
    if (!years.includes(yearGroup)) throw new ApiError("bad_request", `We don't have Year ${yearGroup}'s bell times yet.`);
  }
  // Merged by the database, so changing the theme on one device and the clock on another at the same time keeps both.
  const merged = prefs && Object.keys(prefs).length ? { prefs: sql`coalesce(${user.prefs}, '{}'::jsonb) || ${JSON.stringify(prefs)}::jsonb` } : {};
  const [row] = await db
    .update(user)
    .set({ ...(name !== undefined && { name }), ...(yearGroup !== undefined && { yearGroup }), ...merged, updatedAt: new Date() })
    .where(eq(user.id, person.id))
    .returning();
  if (!row) throw new ApiError("unauthenticated", "You're signed out. Sign in to keep going.");
  return toUser(row);
};
