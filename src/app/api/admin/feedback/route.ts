import { listFeedback } from "@/server/admin/overview";
import { route } from "@/server/http/route";

export const GET = route({ access: "admin" }, async ({ db, user }) => ({ feedback: await listFeedback(db, user.schoolId) }));
