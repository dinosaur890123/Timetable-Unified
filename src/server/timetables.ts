import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Task } from "@/lib/api/contract";
import { tidyTimetable } from "@/lib/schools/tidy";
import { scheduleFor } from "@/lib/timetable/engine";
import { timetableSchema, type SchoolData, type Timetable } from "@/lib/timetable/types";
import type { Db } from "./db";
import { schoolConfig, task, timetable } from "./db/schema";
import { ApiError } from "./http/errors";
import { log } from "./log";
import { schoolById, schoolDataFrom } from "./school";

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

/**
 * Tidies class codes in a timetable that was saved with them, and the tasks that point at those subjects. It happens once: after that
 * there's nothing left to tidy, and this costs nothing.
 */
export const tidySaved = async (db: Db, userId: string, schoolId: string, saved: Timetable, tasks: Task[]): Promise<{ timetable: Timetable; tasks: Task[] }> => {
  const tidied = tidyTimetable(saved, schoolById(schoolId).subjects);
  if (!tidied) return { timetable: saved, tasks };
  const done = await db.transaction(async (tx) => {
    // Only if it's still the one we read. If another device has just saved, the next look tidies that instead.
    const rows = await tx
      .update(timetable)
      .set({ data: tidied.timetable })
      .where(and(eq(timetable.userId, userId), sql`${timetable.data} = ${JSON.stringify(saved)}::jsonb`))
      .returning({ userId: timetable.userId });
    if (!rows.length) return false;
    for (const [from, to] of tidied.moved) await tx.update(task).set({ subjectId: to, updatedAt: sql`${task.updatedAt}` }).where(and(eq(task.userId, userId), eq(task.subjectId, from)));
    return true;
  });
  if (!done) return { timetable: saved, tasks };
  return { timetable: tidied.timetable, tasks: tasks.map((t) => ({ ...t, subjectId: tidied.moved.get(t.subjectId ?? "") ?? t.subjectId })) };
};
