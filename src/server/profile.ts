import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { ProfilePatch, User } from "@/lib/api/contract";
import { schoolYearFor, supportedYears } from "@/lib/timetable/engine";
import { sydneyTime } from "@/lib/timetable/time";
import type { CurrentUser } from "./auth/session";
import type { Db } from "./db";
import { timetable, user } from "./db/schema";
import { ApiError } from "./http/errors";
import { getSchoolData } from "./timetables";
import { toUser } from "./users";

export const updateProfile = async (db: Db, person: CurrentUser, patch: ProfilePatch): Promise<User> => {
  const { name, yearGroup, prefs } = patch;
  const moving = yearGroup !== undefined && yearGroup !== person.yearGroup;
  let schoolYear = 0;
  if (moving) {
    const school = await getSchoolData(db, person.schoolId);
    schoolYear = schoolYearFor(school, sydneyTime().date);
    if (!supportedYears(school).includes(yearGroup)) throw new ApiError("bad_request", `We don't have Year ${yearGroup}'s bell times yet.`);
  }
  // Merged by the database, so changing the theme on one device and the clock on another at the same time keeps both.
  const merged = prefs && Object.keys(prefs).length ? { prefs: sql`coalesce(${user.prefs}, '{}'::jsonb) || ${JSON.stringify(prefs)}::jsonb` } : {};
  const row = await db.transaction(async (tx) => {
    const [changed] = await tx
      .update(user)
      .set({ ...(name !== undefined && { name }), ...(yearGroup !== undefined && { yearGroup }), ...merged, updatedAt: new Date() })
      .where(eq(user.id, person.id))
      .returning();
    // This school year's timetable goes with them, or the next week they add would replace both. The same rule as moveToYear.
    if (changed && moving) {
      await tx
        .update(timetable)
        .set({ data: sql`jsonb_set(${timetable.data}, '{yearGroup}', to_jsonb(${yearGroup}::int))`, updatedAt: new Date() })
        .where(and(eq(timetable.userId, person.id), sql`(${timetable.data}->>'schoolYear')::int >= ${schoolYear}`));
    }
    return changed;
  });
  if (!row) throw new ApiError("unauthenticated", "You're signed out. Sign in to keep going.");
  return toUser(row);
};
