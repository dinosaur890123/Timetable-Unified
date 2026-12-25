import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { taskSchema, type Task } from "@/lib/api/contract";
import type { Db } from "./db";
import { task } from "./db/schema";
import { ApiError } from "./http/errors";

export const MAX_TASKS = 500;
/** All of one person's notes together. They're in every bundle, so without this one account could make its own a megabyte. */
export const MAX_NOTES_BYTES = 100_000;

const time = z.iso.datetime({ offset: true });
/** The contract, with dates that have to be real ones. */
export const savedTaskSchema = taskSchema.extend({
  createdAt: time,
  updatedAt: time,
  doneAt: time.nullable().default(null),
  due: z.iso.date().nullable().default(null),
});

const toTask = (row: typeof task.$inferSelect): Task => ({
  id: row.id,
  title: row.title,
  notes: row.notes,
  subjectId: row.subjectId,
  due: row.due,
  dueSlotId: row.dueSlotId,
  doneAt: row.doneAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

/**
 * Creates or updates. The newest `updatedAt` wins, and it's the database that decides, so two devices saving at once
 * can't undo each other. Whoever loses gets the saved version back. Ids only mean something within one person's tasks,
 * so using somebody else's just makes a task of your own.
 */
export const saveTask = async (db: Db, userId: string, input: Task): Promise<Task> => {
  // A device whose clock runs fast would otherwise win every argument until the rest of the world caught up.
  const now = Date.now();
  const past = (value: string) => new Date(Math.min(Date.parse(value), now)).toISOString();
  const doneAt = input.doneAt === null ? null : past(input.doneAt);

  // In the order the columns are in, because that's how Postgres matches them up.
  const [saved] = await db
    .insert(task)
    .select(
      sql`select ${userId}::text, ${input.id}::uuid, ${input.title}::text, ${input.notes}::text, ${input.subjectId}::text, ${input.due}::date,
            ${input.dueSlotId}::text, ${doneAt}::timestamptz, ${past(input.createdAt)}::timestamptz, ${past(input.updatedAt)}::timestamptz
          from (select count(*) as tasks, coalesce(sum(octet_length(t.notes)), 0) as notes from ${task} t
                where t.user_id = ${userId} and t.id <> ${input.id}::uuid) as others
          where others.tasks < ${MAX_TASKS} and others.notes + octet_length(${input.notes}::text) <= ${MAX_NOTES_BYTES}`,
    )
    .onConflictDoUpdate({
      target: [task.userId, task.id],
      set: Object.fromEntries(
        (["title", "notes", "subjectId", "due", "dueSlotId", "doneAt", "updatedAt"] as const).map((key) => [key, sql.raw(`excluded."${task[key].name}"`)]),
      ),
      setWhere: sql`${task.updatedAt} <= excluded.updated_at`,
    })
    .returning();
  if (saved) return toTask(saved);

  const [newer] = await db.select().from(task).where(and(eq(task.userId, userId), eq(task.id, input.id)));
  if (newer) return toTask(newer);
  throw new ApiError("conflict", "You've run out of room for tasks. Delete some old ones first.");
};
