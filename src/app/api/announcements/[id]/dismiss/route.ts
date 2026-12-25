import { sql } from "drizzle-orm";
import { announcement, announcementDismissal } from "@/server/db/schema";
import { route } from "@/server/http/route";

export const POST = route({ access: "user" }, async ({ db, user, params }) => {
  // Only ever one of this school's, and nothing to do if it's already been taken down.
  await db
    .insert(announcementDismissal)
    .select(sql`select ${user.id}::text, a.id from ${announcement} a where a.id = ${params.id} and a.school_id = ${user.schoolId}`)
    .onConflictDoNothing();
});
