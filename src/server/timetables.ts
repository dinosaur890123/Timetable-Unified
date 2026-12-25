import "server-only";
import { eq } from "drizzle-orm";
import { scheduleFor } from "@/lib/timetable/engine";
import { timetableSchema, type SchoolData, type Timetable } from "@/lib/timetable/types";
import type { Db } from "./db";
import { schoolConfig, timetable } from "./db/schema";
import { ApiError } from "./http/errors";
import { log } from "./log";
import { schoolDataFrom } from "./school";

export const getSchoolData = async (db: Db, schoolId: string): Promise<SchoolData> => {
  const [row] = await db.select({ data: schoolConfig.data }).from(schoolConfig).where(eq(schoolConfig.schoolId, schoolId));
  return schoolDataFrom(schoolId, row?.data);
};

export const saveTimetable = async (db: Db, userId: string, schoolId: string, data: Timetable): Promise<Timetable> => {
  const schedule = scheduleFor(await getSchoolData(db, schoolId), data.yearGroup);
  if (!schedule) throw new ApiError("bad_request", `We don't have Year ${data.yearGroup}'s bell times yet.`);
  const slots = new Set(schedule.slots.map((slot) => slot.id));
  const strays = data.lessons.filter((lesson) => !slots.has(lesson.slotId));
  if (strays.length) {
    // An admin can remove a period that students have classes in. Those classes stay saved, out of sight, so nobody's other changes
    // are refused and they're back if the period is. A class can't be added to a period that isn't there.
    const [row] = await db.select({ data: timetable.data }).from(timetable).where(eq(timetable.userId, userId));
    const kept = new Set(timetableFrom(row?.data)?.lessons.map((lesson) => lesson.slotId));
    const stray = strays.find((lesson) => !kept.has(lesson.slotId));
    if (stray) throw new ApiError("bad_request", `"${stray.slotId}" isn't one of Year ${data.yearGroup}'s periods.`);
  }
  const updatedAt = new Date();
  await db.insert(timetable).values({ userId, data, updatedAt }).onConflictDoUpdate({ target: timetable.userId, set: { data, updatedAt } });
  return data;
};

/** One saved under older rules that no longer fits is as good as none. The student is asked to add it again. */
export const timetableFrom = (saved: unknown): Timetable | null => {
  if (saved == null) return null;
  const parsed = timetableSchema.safeParse(saved);
  if (!parsed.success) log.warn("timetable.saved_data_invalid");
  return parsed.data ?? null;
};
