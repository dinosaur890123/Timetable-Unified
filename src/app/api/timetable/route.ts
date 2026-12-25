import { eq } from "drizzle-orm";
import { timetablePutSchema } from "@/lib/api/contract";
import { timetable } from "@/server/db/schema";
import { route } from "@/server/http/route";
import { saveTimetable } from "@/server/timetables";

export const PUT = route({ access: "user", body: timetablePutSchema, maxBytes: 100_000 }, async ({ db, user, body }) => ({
  timetable: await saveTimetable(db, user.id, user.schoolId, body.timetable),
}));

export const DELETE = route({ access: "user" }, async ({ db, user }) => {
  await db.delete(timetable).where(eq(timetable.userId, user.id));
});
