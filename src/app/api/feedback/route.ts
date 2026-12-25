import { feedbackPostSchema } from "@/lib/api/contract";
import { feedback } from "@/server/db/schema";
import { route } from "@/server/http/route";

export const POST = route({ access: "user", body: feedbackPostSchema, limit: { name: "feedback", max: 5, seconds: 3600 } }, async ({ db, user, body }) => {
  await db.insert(feedback).values({ id: crypto.randomUUID(), schoolId: user.schoolId, userId: user.id, ...body });
});
