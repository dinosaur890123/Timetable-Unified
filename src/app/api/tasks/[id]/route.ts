import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { task } from "@/server/db/schema";
import { ApiError } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { savedTaskSchema, saveTask } from "@/server/tasks";

export const PUT = route({ access: "user", body: savedTaskSchema }, async ({ db, user, params, body }) => {
  if (body.id.toLowerCase() !== params.id.toLowerCase()) throw new ApiError("bad_request", "That task doesn't match its address.");
  return { task: await saveTask(db, user.id, body) };
});

export const DELETE = route({ access: "user" }, async ({ db, user, params }) => {
  // An id that couldn't exist is as gone as one that's been deleted.
  if (z.uuid().safeParse(params.id).success) await db.delete(task).where(and(eq(task.userId, user.id), eq(task.id, params.id)));
});
